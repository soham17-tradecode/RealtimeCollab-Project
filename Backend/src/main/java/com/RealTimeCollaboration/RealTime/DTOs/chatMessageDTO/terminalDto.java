package com.RealTimeCollaboration.RealTime.DTOs.chatMessageDTO;

import lombok.Data;

@Data
public class terminalDto {
    private String roomCode;
    private String sender;
    private String type;
    private String data;
}
