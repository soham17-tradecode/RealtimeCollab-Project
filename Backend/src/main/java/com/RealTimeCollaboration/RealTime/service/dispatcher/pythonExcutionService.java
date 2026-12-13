package com.RealTimeCollaboration.RealTime.service.dispatcher;

import com.RealTimeCollaboration.RealTime.DTOs.codeExecution.codeExecutionRequest;
import com.RealTimeCollaboration.RealTime.DTOs.codeExecution.codeExecutionResponse;
import com.RealTimeCollaboration.RealTime.service.dispatcher.execution.dockerSandboxRunner;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.io.IOException;

@Service
@RequiredArgsConstructor
public class pythonExcutionService implements languageExecutor {
    private final dockerSandboxRunner runner;
    @Override public String language() { return "python"; }
    @Override public codeExecutionResponse execute(codeExecutionRequest request) throws IOException {
        return runner.execute(request);
    }
}
