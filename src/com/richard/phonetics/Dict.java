package com.richard.phonetics;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Read-only offline dictionary, unpacked from the app's assets on first run. */
final class Dict {
    private static final int VERSION = 1; // raise when assets/dict.db changes
    private final SQLiteDatabase db;

    private Dict(SQLiteDatabase db) { this.db = db; }

    static synchronized Dict open(Context c) throws IOException {
        File dir = c.getNoBackupFilesDir(), f = new File(dir, "dict-" + VERSION + ".db");
        if (!f.exists()) {
            File[] old = dir.listFiles();
            if (old != null) for (File o : old) if (o.getName().startsWith("dict-")) o.delete();
            File tmp = new File(dir, "dict-tmp");
            try (InputStream in = c.getAssets().open("dict.db"); OutputStream out = new FileOutputStream(tmp)) {
                byte[] b = new byte[1 << 16];
                for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            }
            if (!tmp.renameTo(f)) throw new IOException("rename failed");
        }
        return new Dict(SQLiteDatabase.openDatabase(f.getPath(), null, SQLiteDatabase.OPEN_READONLY | SQLiteDatabase.NO_LOCALIZED_COLLATORS));
    }

    /** Runs a query with a JSON array of string arguments; returns {"rows":[[...]]} or {"error":"..."}. */
    String query(String sql, String argsJson) {
        JSONObject out = new JSONObject();
        try {
            try {
                JSONArray a = new JSONArray(argsJson), rows = new JSONArray();
                String[] args = new String[a.length()];
                for (int i = 0; i < args.length; i++) args[i] = a.getString(i);
                try (Cursor c = db.rawQuery(sql, args)) {
                    while (c.moveToNext()) {
                        JSONArray r = new JSONArray();
                        for (int i = 0; i < c.getColumnCount(); i++) {
                            if (c.getType(i) == Cursor.FIELD_TYPE_INTEGER) r.put(c.getLong(i)); else r.put(c.getString(i));
                        }
                        rows.put(r);
                    }
                }
                out.put("rows", rows);
            } catch (RuntimeException | JSONException e) {
                out.put("error", String.valueOf(e.getMessage()));
            }
        } catch (JSONException e) { throw new IllegalStateException(e); }
        return out.toString();
    }
}
