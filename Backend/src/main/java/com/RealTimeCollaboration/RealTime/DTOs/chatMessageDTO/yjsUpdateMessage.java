package com.RealTimeCollaboration.RealTime.DTOs.chatMessageDTO;

import lombok.Data;
import java.util.List;

@Data
public class yjsUpdateMessage {
    private String roomCode;
    private String fileName;
    private String sender;
    private String type;
    private String update;
    private String content;
    private List<String> updates;
}
