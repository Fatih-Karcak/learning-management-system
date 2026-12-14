package com.lms.userservice.dto.request;

import com.lms.userservice.domain.enums.UserRole;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class RegisterRequest {

    @NotBlank(message = "Ad boş olamaz")
    @Size(max = 100, message = "Ad en fazla 100 karakter olabilir")
    private String firstName;

    @NotBlank(message = "Soyad boş olamaz")
    @Size(max = 100, message = "Soyad en fazla 100 karakter olabilir")
    private String lastName;

    @Email(message = "Geçerli bir e-posta girin")
    @NotBlank(message = "E-posta boş olamaz")
    @Size(max = 255, message = "E-posta en fazla 255 karakter olabilir")
    private String email;

    @Size(min = 12, max = 72, message = "Şifre 12–72 karakter olmalı")
    @NotBlank(message = "Şifre boş olamaz")
    private String password;

    private UserRole role = UserRole.STUDENT;
}
