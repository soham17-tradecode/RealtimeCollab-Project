package com.RealTimeCollaboration.RealTime.DTOs.chatMessageDTO;

import lombok.Data;

@Data
public class videoSignalDto {
    private String roomCode;
    private String sender;
    private String target;
    private String type;
    private Object payload;
}
