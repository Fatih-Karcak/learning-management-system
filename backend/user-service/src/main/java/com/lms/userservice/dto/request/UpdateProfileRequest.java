package com.lms.userservice.dto.request;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

/**
 * Limits mirror the users table columns, so oversized input is reported as a validation message
 * instead of failing in the database. The password policy matches registration and reset.
 */
@Data
public class UpdateProfileRequest {
    @Size(max = 100, message = "Ad en fazla 100 karakter olabilir")
    private String firstName;
    @Size(max = 100, message = "Soyad en fazla 100 karakter olabilir")
    private String lastName;
    @Size(max = 2000, message = "Hakkında alanı en fazla 2000 karakter olabilir")
    private String bio;
    @Pattern(regexp = "^$|^\\+?[0-9 ()-]{7,20}$", message = "Geçerli bir telefon numarası girin")
    private String phoneNumber;
    @Size(max = 500, message = "Görsel adresi en fazla 500 karakter olabilir")
    @Pattern(regexp = "^$|^https?://\\S+$", message = "Görsel adresi http:// veya https:// ile başlamalı")
    private String avatarUrl;
    // Empty means "keep the current password"; FormData clients send the empty field.
    @Pattern(regexp = "(?s)^$|^.{12,72}$", message = "Şifre 12–72 karakter olmalı")
    private String newPassword;
    @Size(max = 72)
    private String currentPassword;
}
