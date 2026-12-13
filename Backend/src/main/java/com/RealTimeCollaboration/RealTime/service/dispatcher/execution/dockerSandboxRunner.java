package com.RealTimeCollaboration.RealTime.service.dispatcher.execution;

import com.RealTimeCollaboration.RealTime.DTOs.codeExecution.codeExecutionRequest;
import com.RealTimeCollaboration.RealTime.DTOs.codeExecution.codeExecutionResponse;
import com.RealTimeCollaboration.RealTime.service.dispatcher.runningProcessService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

@Service
public class dockerSandboxRunner {
    private static final int MAX_OUTPUT_BYTES = 1024 * 1024;
    private static final int MAX_DOCKER_ERROR_BYTES = 64 * 1024;

    private final runningProcessService processes;
    private final String image;
    private final long timeoutSeconds;

    public dockerSandboxRunner(
            runningProcessService processes,
            @Value("${ide.execution.runner-image:realtime-code-runner:latest}") String image,
            @Value("${ide.execution.timeout-seconds:10}") long timeoutSeconds) {
        this.processes = processes;
        this.image = image;
        this.timeoutSeconds = Math.max(2, timeoutSeconds);
    }

    public codeExecutionResponse execute(codeExecutionRequest request) throws IOException {
        String id = request.getExecutionId();
        String fileName = request.getFileName();
        // The request DTO also validates this value. Keep a local guard before using it in a shell path.
        if (fileName == null || !fileName.matches("[A-Za-z0-9_-]+\\.(java|py|c|cpp)")) {
            throw new IOException("Invalid source filename");
        }

        String container = "ide-exec-" + id.replaceAll("[^A-Za-z0-9_.-]", "");
        long started = System.nanoTime();
        Process executionProcess = null;
        try {
            runDockerCommand("create", "--name", container,
                    "--network", "none",
                    "--memory", "128m", "--memory-swap", "128m",
                    "--cpus", "0.50", "--pids-limit", "32",
                    "--read-only",
                    "--tmpfs", "/work:rw,exec,nosuid,nodev,size=64m,uid=10001,gid=10001,mode=0700",
                    "--tmpfs", "/tmp:rw,nosuid,nodev,size=16m,uid=10001,gid=10001,mode=0700",
                    "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true",
                    "--user", "10001:10001", "--workdir", "/work",
                    "--entrypoint", "sh", image, "-c", "sleep 3600");
            runDockerCommand("start", container);

            // Do not use `docker cp`: it writes through the container archive API and can fail
            // when the container root filesystem is read-only. Stream source into the writable /work tmpfs.
            writeSourceIntoContainer(container, fileName, request.getCode());

            executionProcess = new ProcessBuilder("docker", "exec", "-i", container,
                    "/usr/local/bin/runner-entrypoint", request.getLanguage(), fileName)
                    .redirectErrorStream(true).start();
            processes.add(id, executionProcess, container);

            BoundedCapture capture = new BoundedCapture(executionProcess.getInputStream(), MAX_OUTPUT_BYTES);
            Thread outputReader = new Thread(capture, "ide-output-" + id);
            outputReader.setDaemon(true);
            outputReader.start();

            try (OutputStream stdin = executionProcess.getOutputStream()) {
                String input = request.getInput();
                if (input != null && !input.isEmpty()) {
                    stdin.write(input.getBytes(StandardCharsets.UTF_8));
                }
            }

            boolean finished;
            try {
                finished = executionProcess.waitFor(timeoutSeconds, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IOException("Execution interrupted", e);
            }
            if (!finished) {
                stopContainer(container);
                return response(id, capture.text() + "\n[Execution timed out]", "Execution timed out", 124, started);
            }
            try {
                outputReader.join(1500);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            String output = capture.text();
            if (capture.truncated()) output += "\n[Output truncated at 1 MiB]";
            return response(id, output, "", executionProcess.exitValue(), started);
        } finally {
            processes.remove(id);
            if (executionProcess != null && executionProcess.isAlive()) executionProcess.destroyForcibly();
            stopContainer(container);
        }
    }

    private void writeSourceIntoContainer(String container, String fileName, String code) throws IOException {
        Process writer = new ProcessBuilder("docker", "exec", "-i", container,
                "sh", "-c", "cat > '/work/" + fileName + "'")
                .redirectErrorStream(true).start();
        BoundedCapture errors = new BoundedCapture(writer.getInputStream(), MAX_DOCKER_ERROR_BYTES);
        Thread reader = new Thread(errors, "ide-source-copy-output");
        reader.setDaemon(true);
        reader.start();
        try (OutputStream stdin = writer.getOutputStream()) {
            stdin.write(code.getBytes(StandardCharsets.UTF_8));
        }
        try {
            if (!writer.waitFor(10, TimeUnit.SECONDS)) {
                writer.destroyForcibly();
                throw new IOException("Timed out while transferring source into execution container");
            }
            reader.join(500);
            if (writer.exitValue() != 0) {
                throw new IOException("Could not write source into container: " + errors.text());
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            writer.destroyForcibly();
            throw new IOException("Source transfer interrupted", e);
        }
    }

    private void runDockerCommand(String... args) throws IOException {
        Process process = new ProcessBuilder(buildCommand(args)).redirectErrorStream(true).start();
        BoundedCapture capture = new BoundedCapture(process.getInputStream(), MAX_DOCKER_ERROR_BYTES);
        Thread reader = new Thread(capture, "docker-cli-output");
        reader.setDaemon(true);
        reader.start();
        try {
            if (!process.waitFor(15, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                throw new IOException("Docker command timed out");
            }
            reader.join(500);
            if (process.exitValue() != 0) {
                throw new IOException("Docker command failed: " + capture.text());
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            process.destroyForcibly();
            throw new IOException("Docker command interrupted", e);
        }
    }

    private String[] buildCommand(String... args) {
        String[] command = new String[args.length + 1];
        command[0] = "docker";
        System.arraycopy(args, 0, command, 1, args.length);
        return command;
    }

    private void stopContainer(String name) {
        try {
            Process process = new ProcessBuilder("docker", "rm", "-f", name)
                    .redirectErrorStream(true).start();
            if (!process.waitFor(5, TimeUnit.SECONDS)) process.destroyForcibly();
        } catch (Exception ignored) {
            // Best-effort cleanup; the original execution error remains the useful failure.
        }
    }

    private codeExecutionResponse response(String id, String output, String error, int exit, long started) {
        return new codeExecutionResponse(id, output, error, exit,
                TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started));
    }

    private static final class BoundedCapture implements Runnable {
        private final InputStream input;
        private final int limit;
        private final ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        private volatile boolean truncated;

        BoundedCapture(InputStream input, int limit) {
            this.input = input;
            this.limit = limit;
        }

        @Override
        public void run() {
            byte[] chunk = new byte[8192];
            try {
                int count;
                while ((count = input.read(chunk)) != -1) {
                    synchronized (buffer) {
                        int room = limit - buffer.size();
                        if (room > 0) buffer.write(chunk, 0, Math.min(room, count));
                        if (count > room) truncated = true;
                    }
                }
            } catch (IOException ignored) {
                // The process may be forcibly stopped during timeout or cancellation.
            }
        }

        String text() {
            synchronized (buffer) {
                return buffer.toString(StandardCharsets.UTF_8);
            }
        }

        boolean truncated() {
            return truncated;
        }
    }
}
