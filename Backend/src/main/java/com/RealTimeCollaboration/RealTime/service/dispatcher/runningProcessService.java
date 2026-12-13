package com.RealTimeCollaboration.RealTime.service.dispatcher;

import org.springframework.stereotype.Service;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

@Service
public class runningProcessService {
    private record Running(Process process, String containerName) { }
    private final ConcurrentHashMap<String, Running> running = new ConcurrentHashMap<>();

    public void add(String executionId, Process process, String containerName) {
        running.put(executionId, new Running(process, containerName));
    }
    public void remove(String executionId) { running.remove(executionId); }

    public boolean stop(String executionId) {
        Running job = running.get(executionId);
        if (job == null) return false;
        try {
            Process remove = new ProcessBuilder("docker", "rm", "-f", job.containerName()).redirectErrorStream(true).start();
            if (!remove.waitFor(5, TimeUnit.SECONDS)) remove.destroyForcibly();
        } catch (Exception ignored) { }
        job.process().destroyForcibly();
        running.remove(executionId, job);
        return true;
    }
}
