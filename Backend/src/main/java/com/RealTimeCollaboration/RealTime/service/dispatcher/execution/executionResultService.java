package com.RealTimeCollaboration.RealTime.service.dispatcher.execution;

import com.RealTimeCollaboration.RealTime.DTOs.codeExecution.codeExecutionResponse;
import org.springframework.stereotype.Service;

import java.util.concurrent.ConcurrentHashMap;

@Service
public class executionResultService {

    private static final long RESULT_TTL_MILLIS = 5 * 60 * 1000L;
    private static final int MAX_STORED_RESULTS = 1000;

    private record StoredResult(codeExecutionResponse response, long createdAt) { }

    private final ConcurrentHashMap<String, StoredResult> results = new ConcurrentHashMap<>();

    public void save(String executionId, codeExecutionResponse response) {
        removeExpired();
        if (results.size() >= MAX_STORED_RESULTS) {
            evictOldest();
        }
        results.put(executionId, new StoredResult(response, System.currentTimeMillis()));
    }

    public codeExecutionResponse get(String executionId) {
        StoredResult stored = results.get(executionId);
        if (stored == null) {
            return null;
        }
        if (isExpired(stored)) {
            results.remove(executionId, stored);
            return null;
        }
        return stored.response();
    }

    public void remove(String executionId) {
        results.remove(executionId);
    }

    private void removeExpired() {
        long now = System.currentTimeMillis();
        results.entrySet().removeIf(entry -> now - entry.getValue().createdAt() >= RESULT_TTL_MILLIS);
    }

    private boolean isExpired(StoredResult result) {
        return System.currentTimeMillis() - result.createdAt() >= RESULT_TTL_MILLIS;
    }

    private void evictOldest() {
        results.entrySet().stream()
                .min((left, right) -> Long.compare(left.getValue().createdAt(), right.getValue().createdAt()))
                .ifPresent(entry -> results.remove(entry.getKey(), entry.getValue()));
    }
}
