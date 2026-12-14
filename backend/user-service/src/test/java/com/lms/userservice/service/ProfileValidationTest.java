package com.lms.userservice.service;

import static org.junit.jupiter.api.Assertions.*;

import com.lms.userservice.dto.request.UpdateProfileRequest;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;

class ProfileValidationTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    private UpdateProfileRequest request() {
        var request = new UpdateProfileRequest();
        request.setFirstName("Ada");
        request.setLastName("Yılmaz");
        request.setPhoneNumber("");
        request.setAvatarUrl("");
        request.setNewPassword("");
        return request;
    }

    @Test
    void emptyOptionalFieldsFromAFormAreAccepted() {
        assertTrue(validator.validate(request()).isEmpty());
    }

    @Test
    void passwordChangeFollowsTheRegistrationPolicy() {
        var request = request();
        request.setNewPassword("short-pass");
        assertFalse(validator.validate(request).isEmpty());
        request.setNewPassword("x".repeat(73));
        assertFalse(validator.validate(request).isEmpty());
        request.setNewPassword("a-long-enough-password");
        assertTrue(validator.validate(request).isEmpty());
    }

    @Test
    void oversizedOrUnsafeValuesAreRejectedBeforeTheDatabase() {
        var request = request();
        request.setFirstName("a".repeat(101));
        request.setPhoneNumber("1".repeat(25));
        request.setAvatarUrl("javascript:alert(1)");
        var fields = validator.validate(request).stream().map(v -> v.getPropertyPath().toString()).toList();
        assertTrue(fields.containsAll(java.util.List.of("firstName", "phoneNumber", "avatarUrl")), fields.toString());
    }
}
