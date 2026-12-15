package com.lms.userservice.controller;

import com.lms.userservice.dto.response.ApiResponse;
import com.lms.userservice.dto.response.UserResponse;
import com.lms.userservice.service.UserService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/internal/users")
@RequiredArgsConstructor
public class InternalUserController {

    private final UserService userService;
    private final com.lms.userservice.service.AdminScopeService scopes;
    private final com.lms.userservice.repository.UserRepository users;

    public record Instructor(UUID id, String displayName) {}

    /** Internal only: the gateway never routes /api/v1/internal/**. */
    public record Person(String name, String email) {}

    @GetMapping("/instructor")
    public ApiResponse<Instructor> instructor(
        @org.springframework.web.bind.annotation.RequestParam String email
    ) {
        var user = users
            .findByEmail(email.trim().toLowerCase(java.util.Locale.ROOT))
            .filter(
                u ->
                    u.getRole() ==
                        com.lms.userservice.domain.enums.UserRole.INSTRUCTOR &&
                    u.getStatus() ==
                        com.lms.userservice.domain.enums.UserStatus.ACTIVE
            )
            .orElseThrow(() ->
                new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.NOT_FOUND,
                    "Aktif eğitmen bulunamadı"
                )
            );
        return ApiResponse.success(
            new Instructor(
                user.getId(),
                user.getFirstName() + " " + user.getLastName()
            ),
            "Eğitmen"
        );
    }

    @GetMapping("/{id}/authorization")
    public ApiResponse<Boolean> allowed(
        @PathVariable UUID id,
        @org.springframework.web.bind.annotation.RequestParam String path,
        @org.springframework.web.bind.annotation.RequestParam String method
    ) {
        return ApiResponse.success(
            com.lms.userservice.service.AdminScopeService.allows(
                scopes.scope(id),
                path,
                method
            ),
            "Yetki"
        );
    }

    private final com.lms.userservice.service.AccountToolsService tools;

    @GetMapping("/{id}/preferences")
    public ApiResponse<?> preferences(@PathVariable UUID id) {
        return ApiResponse.success(tools.preferences(id), "Tercihler");
    }

    private final com.lms.userservice.service.SessionService sessions;

    @GetMapping("/{id}/sessions/{sessionId}")
    public ApiResponse<Boolean> session(
        @PathVariable UUID id,
        @PathVariable UUID sessionId
    ) {
        return ApiResponse.success(sessions.active(id, sessionId), "Başarılı");
    }

    /**
     * Display names and e-mail addresses for a batch of users (at most 500 ids), so callers that list many people do
     * not have to look each one up separately. Unknown ids are simply absent from the result.
     */
    @org.springframework.web.bind.annotation.PostMapping("/names")
    public ApiResponse<java.util.Map<UUID, Person>> names(
        @org.springframework.web.bind.annotation.RequestBody java.util.List<UUID> ids
    ) {
        if (ids == null || ids.size() > 500) throw new IllegalArgumentException("En fazla 500 kullanıcı istenebilir");
        var result = new java.util.LinkedHashMap<UUID, Person>();
        for (var user : users.findAllById(new java.util.LinkedHashSet<>(ids)))
            result.put(
                user.getId(),
                new Person((user.getFirstName() + " " + user.getLastName()).trim(), user.getEmail())
            );
        return ApiResponse.success(result, "Başarılı");
    }

    @GetMapping("/{id}")
    public ResponseEntity<ApiResponse<UserResponse>> getUserById(
        @PathVariable UUID id
    ) {
        return ResponseEntity.ok(
            ApiResponse.success(userService.getUserById(id), "Başarılı")
        );
    }
}
