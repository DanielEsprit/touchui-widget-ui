package com.touchwidgetui.core.dialog;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.io.ByteArrayInputStream;
import java.io.StringWriter;
import java.util.Calendar;
import java.util.TimeZone;

import org.junit.jupiter.api.Test;

class JsonWriterTest {

    @Test
    void writesNestedObjects() throws Exception {
        StringWriter out = new StringWriter();
        new JsonWriter(out).beginObject()
                .name("a").value("x")
                .name("b").beginObject().name("c").value(1L).endObject()
                .name("d").value(new String[] {"p", "q"})
                .name("e").value(Double.NaN)
                .endObject();
        assertEquals("{\"a\":\"x\",\"b\":{\"c\":1},\"d\":[\"p\",\"q\"],\"e\":null}", out.toString());
    }

    @Test
    void escapesStrings() throws Exception {
        StringWriter out = new StringWriter();
        new JsonWriter(out).value("a\"b\\c\n</script>& ");
        assertEquals("\"a\\\"b\\\\c\\n\\u003c/script\\u003e\\u0026\\u2028\"", out.toString());
    }

    @Test
    void writesDatesAsIso() throws Exception {
        Calendar cal = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        cal.clear();
        cal.set(2026, Calendar.DECEMBER, 3, 14, 30, 0);
        StringWriter out = new StringWriter();
        new JsonWriter(out).value(cal);
        assertEquals("\"2026-12-03T14:30:00Z\"", out.toString());
    }

    @Test
    void skipsBinaries() {
        assertFalse(JsonWriter.isWritable(new ByteArrayInputStream(new byte[0])));
    }
}
