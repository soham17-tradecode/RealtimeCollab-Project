package com.RealTimeCollaboration.RealTime.config.webSocketConfig;

import com.RealTimeCollaboration.RealTime.JWt.jwtService;
import com.RealTimeCollaboration.RealTime.service.userDetailsService;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;
import org.springframework.http.server.ServerHttpRequest;

import java.security.Principal;
import java.util.List;
import java.util.Map;

@Component
public class JwtCookieHandshakeHandler extends DefaultHandshakeHandler {

    private final jwtService jwtService;
    private final userDetailsService userDetailsService;

    public JwtCookieHandshakeHandler(
            jwtService jwtService,
            userDetailsService userDetailsService
    ) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
    }

    @Override
    protected Principal determineUser(
            ServerHttpRequest request,
            WebSocketHandler wsHandler,
            Map<String, Object> attributes
    ) {
        String token = findCookieValue(request, "accessToken");
        if (token == null || token.isBlank()) {
            return null;
        }

        try {
            String username = jwtService.extractUsername(token);
            UserDetails details = userDetailsService.loadUserByUsername(username);
            if (!jwtService.validateToken(token, details)) {
                return null;
            }

            Authentication authentication =
                    new UsernamePasswordAuthenticationToken(
                            details, null, details.getAuthorities()
                    );
            return authentication;
        } catch (Exception exception) {
            return null;
        }
    }

    private String findCookieValue(ServerHttpRequest request, String cookieName) {
        List<String> headers = request.getHeaders().get(HttpHeaders.COOKIE);
        if (headers == null) return null;

        for (String header : headers) {
            if (header == null) continue;
            for (String item : header.split(";")) {
                String[] pair = item.trim().split("=", 2);
                if (pair.length == 2 && cookieName.equals(pair[0].trim())) {
                    return pair[1].trim();
                }
            }
        }
        return null;
    }
}
