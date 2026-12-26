#target photoshop
// Standalone ExtendScript. Uses a merged duplicate so the clipboard is untouched.
(function () {
    if (!app.documents.length) { alert("请先打开一张图片。"); return; }
    var doc = app.activeDocument;
    if (doc.mode !== DocumentMode.RGB || doc.bitsPerChannel !== BitsPerChannelType.EIGHT) {
        alert("请在 RGB、8 位/通道的文档副本上运行。"); return;
    }
    var win = new Window("dialog", "VecForge Glass Lite");
    win.orientation = "column";
    win.alignChildren = "fill";
    win.add("statictext", undefined, "使用当前选区，无选区时生成居中圆形透镜。");
    function control(title, initial, min, max) {
        var row = win.add("group");
        row.add("statictext", undefined, title).characters = 9;
        var bar = row.add("slider", undefined, initial, min, max);
        var value = row.add("statictext", undefined, String(initial));
        value.characters = 4;
        bar.onChanging = function () { value.text = String(Math.round(bar.value)); };
        return bar;
    }
    var zoom = control("放大 %", 115, 100, 155);
    var frost = control("磨砂 px", 2, 0, 25);
    var glow = control("高光 %", 65, 0, 100);
    var actions = win.add("group");
    actions.add("button", undefined, "取消", {name:"cancel"});
    actions.add("button", undefined, "生成玻璃", {name:"ok"});
    if (win.show() !== 1) return;

    var before = doc.activeHistoryState, oldUnits = app.preferences.rulerUnits;
    var failed = null;
    function glass() {
        var sel = doc.selection, saved, tmp, original = true, bounds;
        try {
            try { bounds = sel.bounds; } catch (ignored) { original = false; }
            if (!bounds) {
                original = false;
                var cx = doc.width.as("px")/2, cy = doc.height.as("px")/2;
                var r = Math.min(cx,cy)*0.63, points = [];
                for (var j=0;j<180;j++) {
                    var angle = j*Math.PI/90;
                    points.push([cx+r*Math.cos(angle),cy+r*Math.sin(angle)]);
                }
                sel.select(points,SelectionType.REPLACE,0,true);
                bounds = sel.bounds;
            }
            var x = (bounds[0].as("px")+bounds[2].as("px"))/2;
            var y = (bounds[1].as("px")+bounds[3].as("px"))/2;
            saved = doc.channels.add();
            sel.store(saved);
            doc.activeChannels = doc.componentChannels;
            sel.deselect();
            tmp = doc.duplicate("VecForge temporary", true);
            var lens = tmp.activeLayer.duplicate(doc, ElementPlacement.PLACEATBEGINNING);
            tmp.close(SaveOptions.DONOTSAVECHANGES);
            tmp = null;
            app.activeDocument = doc;
            doc.activeLayer = lens;
            lens.name = "VecForge Glass Lite";
            var b = lens.bounds, scale = Math.round(zoom.value);
            var dx = (b[0].as("px")+b[2].as("px"))/2-x;
            var dy = (b[1].as("px")+b[3].as("px"))/2-y;
            if (scale > 100) {
                lens.resize(scale,scale,AnchorPosition.MIDDLECENTER);
                lens.translate(dx*(scale/100-1),dy*(scale/100-1));
            }
            if (Math.round(frost.value)>0) lens.applyGaussianBlur(Math.round(frost.value));
            sel.load(saved);
            var white = new SolidColor();
            white.rgb.red = white.rgb.green = white.rgb.blue = 255;
            if (glow.value > 0) {
                sel.fill(white, ColorBlendMode.NORMAL, glow.value*0.12, false);
                sel.stroke(white, Math.max(1,Math.min(12,Math.round(Math.min(doc.width.as("px"),doc.height.as("px"))/400))),
                    StrokeLocation.INSIDE,ColorBlendMode.NORMAL,Math.round(glow.value),false);
            }
            sel.invert();
            var outside = false;
            try { outside = !!sel.bounds; } catch (empty) {}
            if (outside) sel.clear();
            if (original) sel.load(saved); else sel.deselect();
            saved.remove();
        } catch (e) {
            failed = e;
            if (tmp && tmp !== doc) tmp.close(SaveOptions.DONOTSAVECHANGES);
            app.activeDocument = doc;
        }
    }
    var previous = $.global.vecForgeGlassLiteRun;
    try {
        $.global.vecForgeGlassLiteRun = glass;
        app.preferences.rulerUnits = Units.PIXELS;
        doc.suspendHistory("VecForge Glass Lite", "$.global.vecForgeGlassLiteRun()");
        if (failed) throw failed;
    } catch (e) {
        doc.activeHistoryState = before;
        alert("生成失败，请用普通 RGB 照片和局部选区重试。\n" + e);
    } finally {
        $.global.vecForgeGlassLiteRun = previous;
        app.preferences.rulerUnits = oldUnits;
    }
}());
