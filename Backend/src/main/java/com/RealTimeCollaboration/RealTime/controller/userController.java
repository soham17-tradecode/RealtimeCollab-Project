package com.RealTimeCollaboration.RealTime.controller;

import com.RealTimeCollaboration.RealTime.DTOs.Login;
import com.RealTimeCollaboration.RealTime.JWt.jwtService;
import com.RealTimeCollaboration.RealTime.model.registerUser;
import com.RealTimeCollaboration.RealTime.redis.refreshTokenServiceRedis;
import com.RealTimeCollaboration.RealTime.repo.userRepo;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;

@RestController
public class userController {

    private static final Duration ACCESS_COOKIE_TTL = Duration.ofMinutes(15);
    private static final Duration REFRESH_COOKIE_TTL = Duration.ofDays(5);

    @Autowired
    private userRepo userRepo;

    @Autowired
    private BCryptPasswordEncoder passwordEncoder;

    @Autowired
    private AuthenticationManager authenticationManager;

    @Autowired
    private refreshTokenServiceRedis refreshTokenServiceRedis;

    @Autowired
    private jwtService jwtService;

    @PostMapping("/save")
    public String save(@Valid @RequestBody registerUser user) {
        if (user.getPassword().equals(user.getCpassword())) {
            user.setPassword(passwordEncoder.encode(user.getPassword()));
            userRepo.save(user);
        }
        return "user saved";
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(
            @RequestBody Login login,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        registerUser account = userRepo.findByName(login.getUsername());
        if (account == null) {
            return ResponseEntity.badRequest().body("Username not found");
        }

        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(
                        login.getUsername(),
                        login.getPassword()
                )
        );

        String accessToken = jwtService.generateKey(account.getName());
        String refreshToken = UUID.randomUUID().toString();

        refreshTokenServiceRedis.saveRefreshToken(
                login.getUsername(),
                refreshToken
        );

        response.addHeader(
                HttpHeaders.SET_COOKIE,
                buildCookie("refreshToken", refreshToken, REFRESH_COOKIE_TTL, request).toString()
        );
        response.addHeader(
                HttpHeaders.SET_COOKIE,
                buildCookie("accessToken", accessToken, ACCESS_COOKIE_TTL, request).toString()
        );

        return ResponseEntity.ok(Map.of("message", "login successfully"));
    }

    @PostMapping("/me")
    public ResponseEntity<?> me(Authentication authentication) {
        if (authentication == null) {
            return ResponseEntity.status(401).body("Not authenticated");
        }
        return ResponseEntity.ok(Map.of("username", authentication.getName()));
    }

    @PostMapping("/logout")
    public ResponseEntity<?> logout(HttpServletRequest request) {
        ResponseCookie access = buildCookie("accessToken", "", Duration.ZERO, request);
        ResponseCookie refresh = buildCookie("refreshToken", "", Duration.ZERO, request);

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, access.toString())
                .header(HttpHeaders.SET_COOKIE, refresh.toString())
                .body("logged out");
    }

    @PostMapping("/refresh")
    public ResponseEntity<?> refresh(HttpServletRequest request) {
        String refreshToken = findCookie(request, "refreshToken");

        if (refreshToken == null || refreshToken.isBlank()) {
            return ResponseEntity.status(401).body("Refresh token cookie is missing");
        }

        String username =
                refreshTokenServiceRedis.getUserNameFromRedis(refreshToken);

        if (username == null) {
            return ResponseEntity.status(401).body("Refresh token is invalid");
        }

        String storedToken =
                refreshTokenServiceRedis.getRefreshToken(username);

        if (!refreshToken.equals(storedToken)) {
            return ResponseEntity.status(401).body("Refresh token is invalid");
        }

        String newAccessToken = jwtService.generateKey(username);
        ResponseCookie accessCookie = buildCookie(
                "accessToken",
                newAccessToken,
                ACCESS_COOKIE_TTL,
                request
        );

        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, accessCookie.toString())
                .body("Refreshed");
    }

    private String findCookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                return cookie.getValue();
            }
        }
        return null;
    }

    private ResponseCookie buildCookie(
            String name,
            String value,
            Duration maxAge,
            HttpServletRequest request
    ) {
        return ResponseCookie.from(name, value)
                .httpOnly(true)
                // Local development is HTTP. Production HTTPS automatically sets Secure.
                .secure(request.isSecure())
                .path("/")
                .maxAge(maxAge)
                .sameSite("Lax")
                .build();
    }
}
