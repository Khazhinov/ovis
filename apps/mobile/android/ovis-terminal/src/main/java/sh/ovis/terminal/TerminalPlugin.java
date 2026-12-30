package sh.ovis.terminal;

import android.graphics.Color;
import android.graphics.Typeface;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * The terminal of a pane, drawn by the app in the place the page has for it (packages/terminal/native.ts), as OvisTerminalPlugin.swift
 * does on an iPhone. What a program prints comes by a message of its own; only the main frame is heard.
 */
@CapacitorPlugin(name = "OvisTerminal")
public class TerminalPlugin extends Plugin {
    private FrameLayout room;
    private TerminalView view;

    @Override
    public void load() {
        WebView web = getBridge().getWebView();
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(web, "ovisTerminal", Set.of("*"), (from, message, origin, isMain, reply) -> {
            if (!isMain || message.getType() != WebMessageCompat.TYPE_STRING) return;
            try { act(web, new JSONArray(message.getData())); } catch (JSONException wrong) { throw new IllegalArgumentException(wrong); }
        });
    }

    /** `[act, ...]`, as native.ts writes them. A place and a size are in the page's pixels. */
    private void act(WebView web, JSONArray all) throws JSONException {
        float scale = web.getResources().getDisplayMetrics().density;
        String act = all.getString(0);
        if (act.equals("open")) { open(web, all.getInt(1), all.getInt(2), (float) all.getDouble(3) * scale, (float) all.getDouble(4)); return; }
        if (view == null) return;
        switch (act) {
            case "write" -> view.write(all.getString(1).getBytes(StandardCharsets.UTF_8));
            case "place" -> {
                FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(Math.round((float) all.getDouble(3) * scale), Math.round((float) all.getDouble(4) * scale));
                at.leftMargin = web.getLeft() + Math.round((float) all.getDouble(1) * scale);
                at.topMargin = web.getTop() + Math.round((float) all.getDouble(2) * scale);
                view.setLayoutParams(at);
            }
            case "show" -> view.show(all.getInt(1), all.getInt(2), all.getLong(3), all.getBoolean(4), all.getString(5).getBytes(StandardCharsets.UTF_8));
            case "look" -> { view.letters((float) all.getDouble(1) * scale, (float) all.getDouble(2)); cell(web, scale); }
            case "colors" -> {
                int[] colors = new int[19];
                for (int i = 0; i < 19; i++) colors[i] = Color.parseColor(all.getJSONArray(1).getString(i).substring(0, 7));
                view.colors(colors);
            }
            case "focus" -> view.focus(all.getBoolean(1));
            case "commit" -> view.commit();
            case "seen" -> tell(web, "seen", "{\"text\":" + new JSONArray(view.text()) + ",\"drawn\":" + view.drawn() + "}");
            case "close" -> shut();
        }
    }

    private void open(WebView web, int columns, int rows, float size, float lineHeight) {
        shut();
        Typeface plain = Typeface.MONOSPACE;
        view = new TerminalView(web.getContext(), columns, rows, size, lineHeight, plain, Typeface.create(plain, Typeface.BOLD));
        view.typed = (text) -> tell(web, "typed", org.json.JSONObject.quote(text));
        view.wheel = (steps) -> tell(web, "wheel", String.valueOf(steps));
        room = new FrameLayout(web.getContext());
        ((ViewGroup) web.getParent()).addView(room, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        room.addView(view, new FrameLayout.LayoutParams(0, 0));
        cell(web, web.getResources().getDisplayMetrics().density);
    }

    private void shut() {
        if (view != null) { ((ViewGroup) room.getParent()).removeView(room); view.close(); }
        view = null;
    }

    private void cell(WebView web, float scale) { tell(web, "cell", "[" + view.cellWidth() / scale + "," + view.cellHeight() / scale + "]"); }

    private static void tell(WebView web, String what, String value) { web.evaluateJavascript("window.__ovisTerminal?.([\"" + what + "\"," + value + "])", null); }
}
