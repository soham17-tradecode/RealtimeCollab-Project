package com.RealTimeCollaboration.RealTime.controller.chatController;

import com.RealTimeCollaboration.RealTime.DTOs.chatMessageDTO.yjsUpdateMessage;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;
import java.security.Principal;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;

@Controller
@RequiredArgsConstructor
public class yjsController {
    private final SimpMessagingTemplate template;
    private final ConcurrentHashMap<String, RoomDocument> documents = new ConcurrentHashMap<>();
    private static final int MAX_UPDATE_BYTES_BASE64 = 2_000_000;
    private static final int MAX_RETAINED_UPDATES = 20_000;
    private static final class RoomDocument { private final List<String> updates = new ArrayList<>(); }
    private String key(yjsUpdateMessage m) {
        if (m.getRoomCode() == null || m.getFileName() == null || m.getRoomCode().isBlank() || m.getFileName().isBlank()) throw new IllegalArgumentException("roomCode and fileName are required");
        return m.getRoomCode() + "::" + m.getFileName();
    }
    private String topic(yjsUpdateMessage m) { return "/topic/editor/" + m.getRoomCode() + "/" + m.getFileName(); }

    @MessageMapping("/yjs.sync")
    public void sync(yjsUpdateMessage message, Principal principal) {
        String key = key(message);
        message.setSender(principal == null ? "anonymous" : principal.getName());
        RoomDocument state = documents.computeIfAbsent(key, ignored -> new RoomDocument());
        String type = message.getType() == null ? "UPDATE" : message.getType();
        if ("SYNC_REQUEST".equals(type)) {
            yjsUpdateMessage snapshot = new yjsUpdateMessage();
            snapshot.setRoomCode(message.getRoomCode()); snapshot.setFileName(message.getFileName()); snapshot.setType("SYNC_STATE");
            synchronized (state) { snapshot.setUpdates(new ArrayList<>(state.updates)); }
            template.convertAndSend(topic(message), snapshot);
            return;
        }
        if (!"UPDATE".equals(type) && !"AWARENESS".equals(type)) return;
        String update = message.getUpdate();
        if (update == null || update.isBlank() || update.length() > MAX_UPDATE_BYTES_BASE64) return;
        if ("UPDATE".equals(type)) {
            synchronized (state) {
                if (state.updates.size() >= MAX_RETAINED_UPDATES) state.updates.clear();
                state.updates.add(update);
            }
        }
        template.convertAndSend(topic(message), message);
    }
}
