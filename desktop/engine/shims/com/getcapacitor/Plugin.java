package com.getcapacitor;

import java.util.function.BiConsumer;

public class Plugin {
    private android.content.Context ctx;
    private BiConsumer<String, JSObject> out;
    public final void attach(android.content.Context c, BiConsumer<String, JSObject> events) { ctx = c; out = events; load(); }
    public void load() { }
    public android.content.Context getContext() { return ctx; }
    protected void notifyListeners(String event, JSObject data) { out.accept(event, data); }
}
