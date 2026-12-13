package com.RealTimeCollaboration.RealTime.config.webSocketConfig;

import com.RealTimeCollaboration.RealTime.JWt.jwtService;
import com.RealTimeCollaboration.RealTime.service.userDetailsService;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;

@Component
public class StompJwtChannelInterceptor implements ChannelInterceptor {

    private final jwtService jwtService;
    private final userDetailsService userDetailsService;

    public StompJwtChannelInterceptor(
            jwtService jwtService,
            userDetailsService userDetailsService
    ) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor =
                MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);

        if (accessor != null && StompCommand.CONNECT.equals(accessor.getCommand())) {
            String authorization = accessor.getFirstNativeHeader("Authorization");

            if (authorization == null || !authorization.startsWith("Bearer ")) {
                throw new AccessDeniedException("Missing bearer token for chat connection");
            }

            String token = authorization.substring(7);
            try {
                String username = jwtService.extractUsername(token);
                UserDetails userDetails = userDetailsService.loadUserByUsername(username);

                if (!jwtService.validateToken(token, userDetails)) {
                    throw new AccessDeniedException("Invalid chat access token");
                }

                UsernamePasswordAuthenticationToken authentication =
                        new UsernamePasswordAuthenticationToken(
                                userDetails,
                                null,
                                userDetails.getAuthorities()
                        );
                accessor.setUser(authentication);
            } catch (AccessDeniedException exception) {
                throw exception;
            } catch (Exception exception) {
                throw new AccessDeniedException("Unable to authenticate chat connection", exception);
            }
        }

        return message;
    }
}
