package com.RealTimeCollaboration.RealTime.controller.chatController;

import com.RealTimeCollaboration.RealTime.DTOs.JoinRoomDTOs.joinRoomDTO;
import com.RealTimeCollaboration.RealTime.DTOs.chatMessageDTO.charMessageEntity;
import com.RealTimeCollaboration.RealTime.DTOs.chatMessageDTO.chatMessage;
import com.RealTimeCollaboration.RealTime.redis.roomRedis.createRoomRedis;
import com.RealTimeCollaboration.RealTime.repo.chatMessage.chatMessageRepo;
import com.RealTimeCollaboration.RealTime.repo.file.fileMetaDataRepo;
import com.RealTimeCollaboration.RealTime.model.file.fileMetaData;
import com.RealTimeCollaboration.RealTime.service.file.fileService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.time.LocalDateTime;
import java.util.List;

@RestController
@RequiredArgsConstructor
public class chatController {

    private final chatMessageRepo chatMessageRepo;
    private final fileMetaDataRepo fileMetaDataRepo;
    private final fileService fileService;


    private final SimpMessagingTemplate messagingTemplate;

    private final createRoomRedis redisTemplate;

    @MessageMapping("/chat.send")
    public void sendMessage(chatMessage message, Principal principal)
    {
        if (principal == null) {
            throw new org.springframework.messaging.MessagingException(
                    "WebSocket session is not authenticated");
        }
        if (message == null || message.getRoomCode() == null
                || message.getContent() == null || message.getContent().isBlank()) {
            return;
        }

        charMessageEntity entity = new charMessageEntity();
        entity.setSender(principal.getName());
        entity.setContent(message.getContent().trim());
        entity.setRoomCode(message.getRoomCode());
        entity.setMessageType("TEXT");
        entity.setSendAt(LocalDateTime.now());
        charMessageEntity saved = chatMessageRepo.save(entity);

        messagingTemplate.convertAndSend(
                "/topic/room/" + message.getRoomCode(),
                saved
        );
//        messagingTemplate.convertAndSend("/topic/room/"+message.getRoomCode(),message);

    }


    /** Delete the sender's own message for everyone in the room. */
    @DeleteMapping("/roomCode/{roomCode}/messages/{messageId}")
    public ResponseEntity<?> deleteMessage(
            @PathVariable String roomCode,
            @PathVariable Long messageId,
            Principal principal
    ) {
        charMessageEntity message = chatMessageRepo.findById(messageId)
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.NOT_FOUND, "Message not found"));

        if (!roomCode.equals(message.getRoomCode())) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND, "Message not found");
        }
        if (principal == null || !principal.getName().equals(message.getSender())) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.FORBIDDEN, "You can delete only your own messages");
        }
        if (message.isDeleted()) return ResponseEntity.ok(message);

        if ("FILE".equals(message.getMessageType()) && message.getFileId() != null) {
            fileMetaData media = fileMetaDataRepo.findByFileId(message.getFileId());
            if (media != null) {
                if (!roomCode.equals(media.getRoomCode()) || !principal.getName().equals(media.getUploadBy())) {
                    throw new org.springframework.web.server.ResponseStatusException(
                            org.springframework.http.HttpStatus.FORBIDDEN, "You cannot delete this media");
                }
                fileService.deleteUploadedFile(media);
                fileMetaDataRepo.delete(media);
            }
        }

        message.setDeleted(true);
        message.setDeletedAt(LocalDateTime.now());
        message.setContent(null);
        message.setFileId(null);
        message.setFileName(null);
        charMessageEntity saved = chatMessageRepo.save(message);
        messagingTemplate.convertAndSend("/topic/room/" + roomCode, saved);
        return ResponseEntity.ok(saved);
    }

    @PostMapping("/leave")
    public ResponseEntity<?> leaveRoom(@RequestBody joinRoomDTO joinRoomDTO, Authentication authentication)
    {
        String username = authentication.getName();
        redisTemplate.leavesRoom(joinRoomDTO.getRoomCode(),username);
      return ResponseEntity.ok("Left workspace. Room and membership are preserved for resuming.");
    }


    @GetMapping("/roomCode/{roomCode}/messages")
    public List<charMessageEntity> get (@PathVariable String roomCode)
    {
        return chatMessageRepo.findByRoomCode(roomCode).stream()
                .sorted(java.util.Comparator.comparing(
                        charMessageEntity::getSendAt,
                        java.util.Comparator.nullsLast(java.util.Comparator.naturalOrder())
                ))
                .toList();
    }



}
