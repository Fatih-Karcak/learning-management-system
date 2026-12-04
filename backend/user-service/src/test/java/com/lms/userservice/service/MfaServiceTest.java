package com.lms.userservice.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

class MfaServiceTest {

    @Test
    void implementsRfc6238Sha1VectorsWithSixDigits() {
        String key = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
        long[] times = { 59, 1111111109, 1111111111, 1234567890, 2000000000L, 20000000000L };
        String[] expected = { "287082", "081804", "050471", "005924", "279037", "353130" };
        for (int i = 0; i < times.length; i++) assertEquals(expected[i], MfaService.totp(key, times[i] / 30));
    }

    @Test
    void setupStoresEncryptedSecretRatherThanRecoverablePlaintext() {
        var jdbc = mock(JdbcTemplate.class);
        var service = new MfaService(jdbc);
        ReflectionTestUtils.setField(service, "encryptionKey", "unit-test-encryption-key-not-for-deployment");
        UUID id = UUID.randomUUID();
        var setup = service.setup(id, "test@example.test");
        assertEquals(32, setup.secret().length());
        var stored = ArgumentCaptor.forClass(String.class);
        verify(jdbc).update(startsWith("insert into user_mfa"), eq(id), stored.capture());
        assertFalse(stored.getValue().contains(setup.secret()));
        assertTrue(Base64.getDecoder().decode(stored.getValue()).length > 32);
        assertTrue(setup.uri().startsWith("otpauth://totp/"));
    }

    @Test
    void refusesToStartWithoutAnIndependentEncryptionKey() {
        var service = new MfaService(mock(JdbcTemplate.class));
        String jwt = "j".repeat(64);
        ReflectionTestUtils.setField(service, "legacyEncryptionKey", jwt);
        ReflectionTestUtils.setField(service, "encryptionKey", "short");
        assertThrows(IllegalStateException.class, service::validateEncryptionKey);
        ReflectionTestUtils.setField(service, "encryptionKey", jwt);
        assertThrows(IllegalStateException.class, service::validateEncryptionKey);
        ReflectionTestUtils.setField(service, "encryptionKey", "m".repeat(64));
        assertDoesNotThrow(service::validateEncryptionKey);
    }

    @Test
    void secretsEncryptedWithTheFormerJwtKeyRemainReadableAndAreMigrated() {
        var jdbc = mock(JdbcTemplate.class);
        String jwt = "j".repeat(64);
        var legacy = new MfaService(jdbc);
        ReflectionTestUtils.setField(legacy, "encryptionKey", jwt);
        UUID id = UUID.randomUUID();
        String secret = legacy.setup(id, "legacy@example.test").secret();
        var stored = ArgumentCaptor.forClass(String.class);
        verify(jdbc).update(startsWith("insert into user_mfa"), eq(id), stored.capture());

        var current = new MfaService(jdbc);
        ReflectionTestUtils.setField(current, "encryptionKey", "m".repeat(64));
        ReflectionTestUtils.setField(current, "legacyEncryptionKey", jwt);
        var readable = current.decrypt(stored.getValue());
        assertEquals(secret, readable.secret());
        assertTrue(readable.legacy());

        when(jdbc.queryForList(startsWith("select * from user_mfa"), eq(id))).thenReturn(
            java.util.List.of(
                java.util.Map.of("enabled", true, "last_step", -1L, "secret", stored.getValue())
            )
        );
        current.verify(id, MfaService.totp(secret, System.currentTimeMillis() / 30000), false);
        var migrated = ArgumentCaptor.forClass(String.class);
        verify(jdbc).update(eq("update user_mfa set secret=? where user_id=?"), migrated.capture(), eq(id));
        var reread = current.decrypt(migrated.getValue());
        assertEquals(secret, reread.secret());
        assertFalse(reread.legacy());
    }
}
