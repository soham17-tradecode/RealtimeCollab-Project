package com.RealTimeCollaboration.RealTime.service.dispatcher.execution;

import com.RealTimeCollaboration.RealTime.DTOs.codeExecution.codeExecutionRequest;
import com.RealTimeCollaboration.RealTime.DTOs.codeExecution.codeExecutionResponse;
import com.RealTimeCollaboration.RealTime.service.dispatcher.codeExecutionDispatcher;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

@Service
@RequiredArgsConstructor
public class executionManager {

    private static final Logger log = LoggerFactory.getLogger(executionManager.class);
    private static final int CORE_THREADS = 2;
    private static final int MAX_THREADS = 4;
    private static final int QUEUE_CAPACITY = 50;

    private final codeExecutionDispatcher dispatcher;
    private final executionResultService executionResultService;

    private final ThreadPoolExecutor executorService = new ThreadPoolExecutor(
            CORE_THREADS,
            MAX_THREADS,
            60L,
            TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(QUEUE_CAPACITY),
            runnable -> {
                Thread thread = new Thread(runnable);
                thread.setName("ide-execution-" + thread.threadId());
                thread.setDaemon(false);
                return thread;
            },
            new ThreadPoolExecutor.AbortPolicy()
    );

    /** @return false when the bounded execution queue is full. */
    public boolean submit(String executionId, codeExecutionRequest request) {
        try {
            executorService.execute(() -> {
                try {
                    codeExecutionResponse response = dispatcher.execute(request);
                    executionResultService.save(executionId, response);
                } catch (Exception exception) {
                    log.error("Execution {} failed", executionId, exception);
                    executionResultService.save(executionId,
                            new codeExecutionResponse(executionId, "", safeMessage(exception), -1, 0));
                }
            });
            return true;
        } catch (RejectedExecutionException exception) {
            log.warn("Execution queue is full; rejected execution {}", executionId);
            return false;
        }
    }

    private String safeMessage(Exception exception) {
        String message = exception.getMessage();
        return message == null || message.isBlank() ? "Execution failed" : message;
    }

    @PreDestroy
    public void shutdown() {
        executorService.shutdown();
        try {
            if (!executorService.awaitTermination(10, TimeUnit.SECONDS)) {
                executorService.shutdownNow();
            }
        } catch (InterruptedException exception) {
            executorService.shutdownNow();
            Thread.currentThread().interrupt();
        }
    }
}
