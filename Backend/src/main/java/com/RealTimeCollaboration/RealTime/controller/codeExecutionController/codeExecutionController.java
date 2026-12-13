package com.RealTimeCollaboration.RealTime.controller.codeExecutionController;

import com.RealTimeCollaboration.RealTime.DTOs.codeExecution.codeExecutionRequest;
import com.RealTimeCollaboration.RealTime.DTOs.codeExecution.codeExecutionResponse;
import com.RealTimeCollaboration.RealTime.service.dispatcher.execution.executionManager;
import com.RealTimeCollaboration.RealTime.service.dispatcher.execution.executionResultService;
import com.RealTimeCollaboration.RealTime.service.dispatcher.runningProcessService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Locale;
import java.util.UUID;

@RestController
@RequestMapping("/api/run")
@RequiredArgsConstructor
public class codeExecutionController {

    private final executionManager executionManager;
    private final runningProcessService runningProcessService;
    private final executionResultService resultService;

    @PostMapping
    public ResponseEntity<?> executionResponseResponseEntity(
            @Valid @RequestBody codeExecutionRequest request
    ) {
        String language = request.getLanguage().toLowerCase(Locale.ROOT);
        request.setLanguage(language);

        if (!hasMatchingExtension(language, request.getFileName())) {
            return ResponseEntity.badRequest().body("File extension does not match the selected language");
        }

        String executionId = UUID.randomUUID().toString();
        request.setExecutionId(executionId);

        boolean accepted = executionManager.submit(executionId, request);
        if (!accepted) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body("Execution capacity is full. Please retry shortly.");
        }

        return ResponseEntity.accepted().body(executionId);
    }

    @PostMapping("/stop/{executionId}")
    public ResponseEntity<String> stopExe(@PathVariable String executionId) {
        boolean stopped = runningProcessService.stop(executionId);
        if (stopped) {
            return ResponseEntity.ok("Execution stopped successfully");
        }
        return ResponseEntity.badRequest().body("Execution not found or already finished");
    }

    @GetMapping("/result/{executionId}")
    public ResponseEntity<?> getResult(@PathVariable String executionId) {
        codeExecutionResponse response = resultService.get(executionId);
        if (response == null) {
            return ResponseEntity.accepted().body("Still Running");
        }
        resultService.remove(executionId);
        return ResponseEntity.ok(response);
    }

    private boolean hasMatchingExtension(String language, String fileName) {
        return switch (language) {
            case "java" -> fileName.endsWith(".java");
            case "python" -> fileName.endsWith(".py");
            case "c" -> fileName.endsWith(".c");
            case "cpp" -> fileName.endsWith(".cpp");
            default -> false;
        };
    }
}
