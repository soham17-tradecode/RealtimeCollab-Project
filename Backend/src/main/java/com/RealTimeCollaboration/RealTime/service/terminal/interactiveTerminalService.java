package com.RealTimeCollaboration.RealTime.service.terminal;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/** Runs one restricted, persistent Docker workspace per collaborative room. */
@Service
public class interactiveTerminalService {

    private static final Logger log = LoggerFactory.getLogger(interactiveTerminalService.class);
    private static final int MAX_COMMAND_LENGTH = 4096;
    private static final int MAX_OUTPUT_BYTES = 64 * 1024;
    private static final long COMMAND_TIMEOUT_SECONDS = 120;
    private static final long SESSION_IDLE_MILLIS = TimeUnit.MINUTES.toMillis(30);

    private record Session(String containerName, long lastUsedAt) {
        Session touched() { return new Session(containerName, System.currentTimeMillis()); }
    }

    private final Map<String, Session> sessions = new ConcurrentHashMap<>();
    private final Map<String, Object> roomExecutionLocks = new ConcurrentHashMap<>();
    private final Object sessionLock = new Object();
    private final String image;
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(
            2, 4, 60, TimeUnit.SECONDS, new ArrayBlockingQueue<>(40),
            runnable -> {
                Thread thread = new Thread(runnable, "interactive-terminal");
                thread.setDaemon(true);
                return thread;
            }, new ThreadPoolExecutor.AbortPolicy()
    );

    public interactiveTerminalService(
            @Value("${ide.terminal.image:${ide.execution.runner-image:realtime-code-runner:latest}}") String image) {
        this.image = image;
    }

    public void execute(String roomCode, String command, Consumer<String> resultCallback) {
        if (roomCode == null || !roomCode.matches("[A-Za-z0-9_-]{1,32}")) {
            resultCallback.accept("Invalid room identifier.");
            return;
        }
        if (command == null || command.isBlank()) {
            resultCallback.accept("");
            return;
        }
        if (command.length() > MAX_COMMAND_LENGTH || command.indexOf('\0') >= 0 || command.indexOf('\n') >= 0) {
            resultCallback.accept("Command is too long or contains an unsupported control character.");
            return;
        }

        try {
            executor.execute(() -> {
                Object roomLock = roomExecutionLocks.computeIfAbsent(roomCode, ignored -> new Object());
                synchronized (roomLock) {
                    try {
                        String container = getOrCreateSession(roomCode);
                        resultCallback.accept(runCommand(container, command));
                    } catch (Exception exception) {
                        log.error("Terminal command failed for room {}", roomCode, exception);
                        resultCallback.accept("Terminal error: " + safeMessage(exception));
                    }
                }
            });
        } catch (RejectedExecutionException exception) {
            resultCallback.accept("Terminal is busy. Please try again in a moment.");
        }
    }

    private String getOrCreateSession(String roomCode) throws IOException {
        synchronized (sessionLock) {
            cleanupExpiredSessions();
            Session existing = sessions.get(roomCode);
            if (existing != null && containerIsRunning(existing.containerName())) {
                sessions.put(roomCode, existing.touched());
                return existing.containerName();
            }
            if (existing != null) {
                removeContainer(existing.containerName());
                sessions.remove(roomCode);
            }

            String suffix = roomCode.toLowerCase().replaceAll("[^a-z0-9_-]", "-");
            String container = "ide-terminal-" + suffix;
            removeContainer(container);
            runDocker("run", "-d", "--name", container,
                    "--network", "bridge",
                    "--memory", "256m", "--memory-swap", "256m",
                    "--cpus", "0.50", "--pids-limit", "64",
                    "--read-only",
                    "--tmpfs", "/work:rw,exec,nosuid,nodev,size=128m,uid=10001,gid=10001,mode=0700",
                    "--tmpfs", "/tmp:rw,nosuid,nodev,size=64m,uid=10001,gid=10001,mode=1777",
                    "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true",
                    "--user", "10001:10001", "--workdir", "/work",
                    "--env", "HOME=/work", "--env", "PIP_CACHE_DIR=/tmp/pip-cache",
                    "--entrypoint", "sh", image, "-lc", "while :; do sleep 3600; done");
            sessions.put(roomCode, new Session(container, System.currentTimeMillis()));
            return container;
        }
    }

    private String runCommand(String container, String command) throws IOException {
        String persistentCommand = "cd \"$(cat /work/.terminal-cwd 2>/dev/null || printf /work)\" 2>/dev/null || cd /work; "
                + command + "; command_status=$?; pwd > /work/.terminal-cwd; exit \"$command_status\"";
        Process process = new ProcessBuilder("docker", "exec", "-i", container,
                "sh", "-lc", persistentCommand).redirectErrorStream(true).start();
        BoundedCapture capture = new BoundedCapture(process.getInputStream(), MAX_OUTPUT_BYTES);
        Thread reader = new Thread(capture, "terminal-output-reader");
        reader.setDaemon(true);
        reader.start();
        // Close stdin: ordinary shell commands run non-interactively, while their output is streamed back.
        process.getOutputStream().close();

        try {
            if (!process.waitFor(COMMAND_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                return capture.text() + "\n[Command timed out after 120 seconds]";
            }
            reader.join(1500);
            String output = capture.text();
            if (capture.truncated()) output += "\n[Output truncated at 64 KiB]";
            if (process.exitValue() != 0) output += (output.isEmpty() ? "" : "\n") + "[exit code: " + process.exitValue() + "]";
            return output.isBlank() ? "[Command completed]" : output;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            process.destroyForcibly();
            throw new IOException("Terminal command interrupted", exception);
        }
    }

    private boolean containerIsRunning(String container) {
        try {
            Process process = new ProcessBuilder("docker", "inspect", "-f", "{{.State.Running}}", container)
                    .redirectErrorStream(true).start();
            byte[] bytes = process.getInputStream().readAllBytes();
            return process.waitFor(5, TimeUnit.SECONDS) && process.exitValue() == 0
                    && new String(bytes, StandardCharsets.UTF_8).trim().equals("true");
        } catch (Exception ignored) {
            return false;
        }
    }

    private void cleanupExpiredSessions() {
        long now = System.currentTimeMillis();
        sessions.entrySet().removeIf(entry -> {
            if (now - entry.getValue().lastUsedAt() <= SESSION_IDLE_MILLIS) return false;
            removeContainer(entry.getValue().containerName());
            return true;
        });
    }

    private void runDocker(String... arguments) throws IOException {
        String[] command = new String[arguments.length + 1];
        command[0] = "docker";
        System.arraycopy(arguments, 0, command, 1, arguments.length);
        Process process = new ProcessBuilder(command).redirectErrorStream(true).start();
        try {
            if (!process.waitFor(30, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                throw new IOException("Docker did not respond in time");
            }
            String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            if (process.exitValue() != 0) throw new IOException(output.isBlank() ? "Docker command failed" : output.trim());
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            process.destroyForcibly();
            throw new IOException("Docker operation interrupted", exception);
        }
    }

    private void removeContainer(String container) {
        try {
            Process process = new ProcessBuilder("docker", "rm", "-f", container)
                    .redirectErrorStream(true).start();
            if (!process.waitFor(8, TimeUnit.SECONDS)) process.destroyForcibly();
        } catch (Exception ignored) {
            // Best-effort cleanup.
        }
    }

    private String safeMessage(Exception exception) {
        String message = exception.getMessage();
        return message == null || message.isBlank() ? "Unable to execute command" : message;
    }

    @PreDestroy
    public void shutdown() {
        executor.shutdownNow();
        sessions.values().forEach(session -> removeContainer(session.containerName()));
        sessions.clear();
        roomExecutionLocks.clear();
    }

    private static final class BoundedCapture implements Runnable {
        private final InputStream input;
        private final int limit;
        private final ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        private volatile boolean truncated;

        private BoundedCapture(InputStream input, int limit) {
            this.input = input;
            this.limit = limit;
        }

        @Override
        public void run() {
            byte[] chunk = new byte[4096];
            try {
                int count;
                while ((count = input.read(chunk)) != -1) {
                    synchronized (buffer) {
                        int room = limit - buffer.size();
                        if (room > 0) buffer.write(chunk, 0, Math.min(room, count));
                        if (count > room) truncated = true;
                    }
                }
            } catch (IOException ignored) { }
        }

        private String text() {
            synchronized (buffer) { return buffer.toString(StandardCharsets.UTF_8); }
        }

        private boolean truncated() { return truncated; }
    }
}
