package com.RealTimeCollaboration.RealTime.DTOs.chatMessageDTO;

import jakarta.persistence.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@Table(name = "chat")
@Entity
public class charMessageEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String roomCode;
    private String sender;
    private String content;
    private String fileName;
    private String fileId;
    private String messageType;
    private LocalDateTime sendAt;

    // Soft-delete fields used by the delete-for-everyone chat feature.
    // Lombok @Data generates isDeleted(), setDeleted(), and setDeletedAt().
    @Column(nullable = false)
    private boolean deleted = false;

    private LocalDateTime deletedAt;
}
