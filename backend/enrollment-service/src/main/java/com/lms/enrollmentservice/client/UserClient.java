package com.lms.enrollmentservice.client;

import com.lms.enrollmentservice.dto.response.UserInfoResult;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.service.annotation.GetExchange;
import org.springframework.web.service.annotation.HttpExchange;

import java.util.UUID;

@HttpExchange(url = "/api/v1/internal/users")
public interface UserClient {
    record Person(String name, String email) {}

    record Names(boolean success, java.util.Map<UUID, Person> data) {}

    /** Display names and e-mail addresses for up to 500 users in one call. */
    @org.springframework.web.service.annotation.PostExchange("/names")
    Names names(@org.springframework.web.bind.annotation.RequestBody java.util.List<UUID> ids);

    @GetExchange("/{id}")
    UserInfoResult getUserById(@PathVariable UUID id);
}