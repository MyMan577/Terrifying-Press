package com.getcapacitor;

import org.json.JSONArray;
import org.json.JSONObject;

/** One call from the page. Answered once; later answers are dropped, as in Capacitor. */
public class PluginCall {
    public interface Answer { void send(JSONObject ok, String error, String code); }
    private final JSObject d;
    private final Answer a;
    private boolean done = false;
    public PluginCall(JSONObject data, Answer a) { d = JSObject.of(data); this.a = a; }
    private void send(JSONObject ok, String err, String code) { synchronized (this) { if (done) return; done = true; } a.send(ok, err, code); }
    public void resolve() { send(new JSONObject(), null, null); }
    public void resolve(JSObject o) { send(o, null, null); }
    public void reject(String m) { send(null, m, null); }
    public void reject(String m, String code) { send(null, m, code); }
    public JSObject getData() { return d; }
    public String getString(String k) { return getString(k, null); }
    public String getString(String k, String def) { Object o = d.opt(k); return o instanceof String ? (String) o : def; }
    private Number num(String k) { Object o = d.opt(k); return o instanceof Number ? (Number) o : null; }
    public Integer getInt(String k) { return getInt(k, null); }
    public Integer getInt(String k, Integer def) { Number n = num(k); return n == null || n.doubleValue() != Math.rint(n.doubleValue()) ? def : (Integer) n.intValue(); }
    public Double getDouble(String k) { return getDouble(k, null); }
    public Double getDouble(String k, Double def) { Number n = num(k); return n == null ? def : (Double) n.doubleValue(); }
    public Float getFloat(String k) { return getFloat(k, null); }
    public Float getFloat(String k, Float def) { Number n = num(k); return n == null ? def : (Float) n.floatValue(); }
    public Boolean getBoolean(String k) { return getBoolean(k, null); }
    public Boolean getBoolean(String k, Boolean def) { Object o = d.opt(k); return o instanceof Boolean ? (Boolean) o : def; }
    public JSObject getObject(String k) { Object o = d.opt(k); return o instanceof JSONObject ? JSObject.of((JSONObject) o) : null; }
    public JSArray getArray(String k) { return getArray(k, null); }
    public JSArray getArray(String k, JSArray def) { Object o = d.opt(k); return o instanceof JSONArray ? new JSArray(o.toString()) : def; }
}
