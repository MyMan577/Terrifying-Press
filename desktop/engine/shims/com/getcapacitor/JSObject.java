package com.getcapacitor;

import org.json.JSONObject;

/** Capacitor's JSObject: put() chains, a missing or null text is null. */
public class JSObject extends JSONObject {
    public JSObject() { }
    public JSObject(String s) { super(s); }
    static JSObject of(JSONObject o) { JSObject r = new JSObject(); for (String k : o.keySet()) r.put(k, o.get(k)); return r; }
    @Override public JSObject put(String k, boolean v) { super.put(k, v); return this; }
    @Override public JSObject put(String k, int v) { super.put(k, v); return this; }
    @Override public JSObject put(String k, long v) { super.put(k, v); return this; }
    @Override public JSObject put(String k, double v) { return put(k, (Object) (Double.isFinite(v) ? v : null)); }
    @Override public JSObject put(String k, float v) { return put(k, (double) v); }
    @Override public JSObject put(String k, Object v) { super.put(k, v); return this; }
    @Override public String getString(String k) { return getString(k, null); }
    public String getString(String k, String d) { return has(k) && !isNull(k) ? get(k).toString() : d; }
}
