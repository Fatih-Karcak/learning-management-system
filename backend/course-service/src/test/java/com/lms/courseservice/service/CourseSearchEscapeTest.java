package com.lms.courseservice.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class CourseSearchEscapeTest {

    @Test
    void wildcardCharactersInSearchTextAreMatchedLiterally() {
        assertEquals("100\\%", CourseService.escapeLike("100%"));
        assertEquals("c\\_sharp", CourseService.escapeLike("c_sharp"));
        assertEquals("a\\\\b", CourseService.escapeLike("a\\b"));
        assertEquals("java", CourseService.escapeLike("java"));
    }
}
