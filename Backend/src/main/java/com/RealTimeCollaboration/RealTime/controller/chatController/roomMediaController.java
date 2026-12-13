package com.RealTimeCollaboration.RealTime.controller.chatController;

import com.RealTimeCollaboration.RealTime.DTOs.chatMessageDTO.terminalDto;
import com.RealTimeCollaboration.RealTime.DTOs.chatMessageDTO.videoSignalDto;
import com.RealTimeCollaboration.RealTime.service.terminal.interactiveTerminalService;
import com.RealTimeCollaboration.RealTime.redis.roomRedis.createRoomRedis;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;

import java.security.Principal;

@Controller
public class roomMediaController {

    private final SimpMessagingTemplate messagingTemplate;
    private final interactiveTerminalService terminalService;
    private final createRoomRedis roomRedis;

    public roomMediaController(
            SimpMessagingTemplate messagingTemplate,
            interactiveTerminalService terminalService,
            createRoomRedis roomRedis) {
        this.messagingTemplate = messagingTemplate;
        this.terminalService = terminalService;
        this.roomRedis = roomRedis;
    }

    @MessageMapping("/video.signal")
    public void videoSignal(videoSignalDto signal) {
        if (signal != null && signal.getRoomCode() != null) {
            messagingTemplate.convertAndSend("/topic/video/" + signal.getRoomCode(), signal);
        }
    }

    @MessageMapping("/terminal.event")
    public void terminalEvent(terminalDto event, Principal principal) {
        if (event == null || event.getRoomCode() == null || principal == null) return;
        if (!"command".equals(event.getType())) return;

        String roomCode = event.getRoomCode();
        String username = principal.getName();
        if (!roomRedis.member(username, roomCode)) return;

        // Echo the command to the other collaborators in the same room.
        terminalDto inputEvent = new terminalDto();
        inputEvent.setRoomCode(roomCode);
        inputEvent.setSender(username);
        inputEvent.setType("input");
        inputEvent.setData(event.getData());
        messagingTemplate.convertAndSend("/topic/terminal/" + roomCode, inputEvent);

        terminalService.execute(roomCode, event.getData(), output -> {
            terminalDto outputEvent = new terminalDto();
            outputEvent.setRoomCode(roomCode);
            outputEvent.setSender("terminal");
            outputEvent.setType("output");
            outputEvent.setData(output);
            messagingTemplate.convertAndSend("/topic/terminal/" + roomCode, outputEvent);
        });
    }
}
