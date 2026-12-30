package sh.ovis.terminal;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.res.AssetManager;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** What herdr and herdr-core printed, and what they say the screen shows then: the recordings the web terminal is held to (apps/web/ways/ways.recorded.ts), and its rule. */
@RunWith(AndroidJUnit4.class)
public class RecordingTest {
    /** What JavaScript's trimEnd takes away: a blank that no line is broken at, too, which Java keeps. */
    private static final String ENDS = "[\\s\\u00a0\\ufeff\\p{Zs}]+$";

    private static List<String> lines(String text, boolean pictures) {
        List<String> all = new ArrayList<>();
        for (String line : Normalizer.normalize(text, Normalizer.Form.NFC).replaceAll(ENDS, "").split("\n", -1)) if (!pictures || !line.replaceAll(ENDS, "").isEmpty()) all.add(line);
        return all;
    }

    private static int columns(String text) { try (Engine engine = new Engine(1000, 1, 0)) { engine.write(text); return engine.look(true, (y, runs) -> {}).x(); } }

    private static List<String> differ(List<String> rows, List<String> lines, int columns, boolean joins, boolean full) {
        ArrayDeque<String> left = new ArrayDeque<>(rows);
        List<String> wrong = new ArrayList<>();
        for (int i = lines.size() - 1; i >= 0; i--) {
            String said = lines.get(i).replaceAll(ENDS, ""), last = left.pollLast();
            if (last == null) { if (joins && full) break; wrong.add("(no row) | " + said); continue; }
            String shown = last.replaceAll(ENDS, "");
            while (joins && shown.length() < said.length() && !left.isEmpty() && !left.peekLast().replaceAll(ENDS, "").isEmpty()) {
                String row = left.pollLast();
                shown = ((said.endsWith(row + shown) ? row : row.replaceFirst(" $", "")) + shown).replaceAll(ENDS, "");
            }
            boolean cut = joins && full && left.isEmpty() && !shown.isEmpty() && said.endsWith(shown) && columns(said) - columns(shown) >= columns - 1;
            if (!shown.equals(said) && !cut) wrong.add(shown + " | " + said);
        }
        for (String shown : left) wrong.add(shown + " | (no line)");
        return wrong;
    }

    @Test
    public void everyRecordingEndsWithTheScreenItsRuntimeSays() throws Exception {
        AssetManager assets = InstrumentationRegistry.getInstrumentation().getContext().getAssets();
        int seen = 0;
        for (String name : assets.list("")) {
            // the build unpacks a .gz, and takes that off its name
            if (!name.endsWith(".json")) continue;
            seen++;
            JSONObject all;
            try (InputStream in = assets.open(name)) { all = new JSONObject(new String(in.readAllBytes(), StandardCharsets.UTF_8)); }
            JSONArray events = all.getJSONArray("events");
            boolean herdr1 = name.contains("herdr1"), pictures = name.startsWith("pictures");
            try (Engine engine = new Engine(all.getJSONObject("size").getInt("cols"), all.getJSONObject("size").getInt("rows"), 0)) {
                for (int i = 0; i < events.length(); i++) if (events.getJSONArray(i).getString(1).equals("o")) engine.write(events.getJSONArray(i).getString(2));
                String[] shown = engine.text();
                String screen = all.getString("screen");
                List<String> wrong = differ(lines(String.join("\n", shown), pictures), lines(herdr1 ? screen.replace("हिन्दी", "हि  ") : screen, pictures), engine.columns(), !herdr1, !shown[shown.length - 1].replaceAll(ENDS, "").isEmpty());
                assertEquals(name, List.of(), wrong);
            }
        }
        assertTrue("only " + seen + " recordings", seen > 30);
    }
}
