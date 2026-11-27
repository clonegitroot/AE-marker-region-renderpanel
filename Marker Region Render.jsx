/*
 * Marker Region Render 1.0.0 for After Effects 26 (ExtendScript / ScriptUI).
 * Dockable: Scripts/ScriptUI Panels, then open from Window after restarting AE.
 * Floating: File > Scripts > Run Script File.
 */
(function (context) {
    var TITLE = "Marker Region Render";
    var DEFAULT_TEMPLATE = "After Effects default";
    var FRAME_TOKEN = "_[#####]";
    var QUEUE_TICKS_PER_SECOND = 30720;
    // Keys are AE output formats, independent of the names of saved templates.
    var EXTENSIONS = {
        "h.264": ".mp4", "quicktime": ".mov", "video for windows": ".avi", "avi": ".avi",
        "aiff": ".aif", "wav": ".wav", "wave": ".wav", "mp3": ".mp3",
        "png": ".png", "jpeg": ".jpg", "tiff": ".tif", "openexr": ".exr",
        "photoshop": ".psd", "cineon": ".cin", "dpx": ".dpx", "iff": ".iff",
        "radiance": ".hdr", "sgi": ".sgi", "targa": ".tga", "bmp": ".bmp",
        "animated gif": ".gif"
    };

    function trim(text) {
        return String(text || "").replace(/^\s+|\s+$/g, "");
    }

    function pad(number, width) {
        var text = String(number);
        while (text.length < width) text = "0" + text;
        return text;
    }

    function cleanName(text) {
        text = trim(text).replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ");
        text = text.replace(/[\\\/:*?"<>|\[\]%\x00-\x1F\x7F]/g, "_");
        text = text.replace(/^\.+|[. ]+$/g, "");
        // 100 UTF-16 units leaves room for suffixes and multi-byte filenames.
        text = text.substr(0, 100).replace(/[\uD800-\uDBFF]$|[. ]+$/g, "");
        if (/^(CON|PRN|AUX|NUL|COM[1-9\u00B9\u00B2\u00B3]|LPT[1-9\u00B9\u00B2\u00B3])(?:\.|$)/i.test(text)) {
            text = "_" + text;
        }
        return text || "Untitled";
    }

    function markerTitle(marker) {
        var fields = [marker.comment, marker.chapter, marker.url, marker.frameTarget, marker.cuePointName];
        for (var i = 0; i < fields.length; i++) {
            if (trim(fields[i])) return String(fields[i]);
        }
        return "";
    }

    function templateFor(title, mainTemplate, rules) {
        var text = title.toLowerCase();
        for (var i = 0; i < rules.length; i++) {
            if (rules[i].keyword && text.indexOf(rules[i].keyword) >= 0) {
                return rules[i].template === null ? mainTemplate : rules[i].template;
            }
        }
        return mainTemplate;
    }

    function activeComp() {
        var item = app.project && app.project.activeItem;
        return item instanceof CompItem ? item : null;
    }

    function readRegions(comp) {
        var markers = comp.markerProperty;
        var count = markers ? markers.numKeys : 0;
        var frameDuration = comp.frameDuration;
        var totalFrames = Math.round(comp.duration / frameDuration);
        var result = { regions: [], skipped: 0, displayStart: comp.displayStartFrame };
        if (!count) return result;
        var frame = Math.max(0, Math.min(totalFrames, Math.ceil(markers.keyTime(1) / frameDuration - 0.0000001)));
        for (var i = 1; i <= count; i++) {
            // Use the first frame at or after each marker, sharing the boundary between clips.
            var end = i === count ? totalFrames :
                Math.max(0, Math.min(totalFrames, Math.ceil(markers.keyTime(i + 1) / frameDuration - 0.0000001)));
            if (end > frame) {
                var title = markerTitle(markers.keyValue(i));
                result.regions.push({
                    index: i, start: frame, end: end, title: title,
                    name: title ? cleanName(title) : "Marker_" + pad(i, 3)
                });
            } else {
                result.skipped++;
            }
            frame = end;
        }
        return result;
    }

    function outputFormat(module) {
        var format = trim(module.getSettings(GetSettingsFormat.STRING).Format);
        var sequence = / sequence$/i.test(format);
        var key = format.replace(/ sequence$/i, "").toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(EXTENSIONS, key)) {
            throw new Error("This AE output format is unavailable in the panel: " + (format || "unknown") +
                ". Choose a supported template or use the native Render Queue.");
        }
        return { extension: EXTENSIONS[key], sequence: sequence };
    }

    function filenameStem(name) {
        return name.replace(/\.[^.]+$/, "");
    }

    function pathKey(folder) {
        return folder.absoluteURI.toLowerCase();
    }

    function reserveFile(stems, name) {
        var stem = filenameStem(name).replace(/_?\[#+\]$/, "").toLowerCase();
        stems["$" + stem] = true;
        // Also reserve the base of a numbered image sequence already present on disk.
        var frameSuffix = /_[0-9]+$/.exec(stem);
        if (frameSuffix) stems["$" + stem.substr(0, frameSuffix.index)] = true;
    }

    function occupiedNames(queue, folder) {
        var stems = {};
        var destination = pathKey(folder);
        var existing = folder.getFiles();
        if (!existing) throw new Error("Cannot read the output folder.");
        for (var i = 0; i < existing.length; i++) {
            var name = File.decode(existing[i].name);
            if (existing[i] instanceof Folder) {
                stems["$" + name.toLowerCase()] = true;
                // A directory can also have a name ending in .mov, .mp4, etc.
                stems["$" + filenameStem(name).toLowerCase()] = true;
            } else {
                reserveFile(stems, name);
            }
        }
        for (var j = 1; j <= queue.numItems; j++) {
            var item = queue.item(j);
            for (var k = 1; k <= item.numOutputModules; k++) {
                var file = item.outputModule(k).file;
                if (file && pathKey(file.parent) === destination) {
                    reserveFile(stems, File.decode(file.name));
                }
            }
        }
        return stems;
    }

    function outputFile(folder, stems, nextSuffix, base, format) {
        var key = "$" + base.toLowerCase();
        var stem = base;
        var number = nextSuffix[key] || 1;
        var suffix = (format.sequence ? FRAME_TOKEN : "") + format.extension;
        var file = new File(folder.absoluteURI + "/" + encodeURIComponent(stem + suffix));
        while (stems["$" + stem.toLowerCase()] || file.exists || new Folder(file.absoluteURI).exists) {
            stem = base + "_" + pad(number++, 3);
            file = new File(folder.absoluteURI + "/" + encodeURIComponent(stem + suffix));
        }
        nextSuffix[key] = number;
        stems["$" + stem.toLowerCase()] = true;
        return file;
    }

    function listTemplates(queue, comp) {
        if (queue.numItems) return queue.item(1).outputModule(1).templates;
        if (queue.rendering) throw new Error("Wait for the current AE render to finish.");
        app.beginUndoGroup("Read Marker Region Templates");
        var probe;
        try {
            probe = queue.items.add(comp);
            return probe.outputModule(1).templates;
        } finally {
            try {
                if (probe) probe.remove();
            } finally {
                app.endUndoGroup();
            }
        }
    }

    function setFrameRange(item, frameDuration, region) {
        // AE 26 rounds queue times to ticks. Keep both endpoints inside the range
        // so native rendering starts on the intended frame and stops before the next region.
        var start = Math.ceil(region.start * frameDuration * QUEUE_TICKS_PER_SECOND - 0.0000001);
        var end = Math.floor(region.end * frameDuration * QUEUE_TICKS_PER_SECOND + 0.0000001);
        start /= QUEUE_TICKS_PER_SECOND;
        end /= QUEUE_TICKS_PER_SECOND;
        // The setters can warn about a nonzero display offset even though rendering
        // uses comp-relative time. Verify the accepted values after the setters run.
        app.beginSuppressDialogs();
        try {
            item.timeSpanStart = start;
            item.timeSpanDuration = end - start;
        } finally {
            app.endSuppressDialogs(false);
        }
        var tolerance = frameDuration / 1000;
        if (Math.abs(item.timeSpanStart - start) > tolerance ||
            Math.abs(item.timeSpanDuration - (end - start)) > tolerance) {
            throw new Error("AE did not accept the requested frame range.");
        }
    }

    function addBatch(queue, comp, regions, folder, toAME, startAME) {
        if (queue.rendering) throw new Error("Wait for the current AE render to finish.");
        var stems = occupiedNames(queue, folder);
        var nextSuffix = {};
        var added = [];
        var paused = [];
        var cleanup = [];
        var formats = {};
        var label = "";
        var firstNewIndex = queue.numItems + 1;

        function restoreExisting(currentQueue) {
            for (var p = 0; p < paused.length; p++) {
                try {
                    var entry = paused[p];
                    var prior = currentQueue.item(entry.index);
                    var priorFile = prior.outputModule(1).file;
                    if (prior.comp.id !== entry.compId || !priorFile || priorFile.absoluteURI !== entry.path) {
                        throw new Error("Queue order changed.");
                    }
                    prior.render = true;
                    if (prior.status !== RQItemStatus.QUEUED) throw new Error("Item could not be restored.");
                } catch (restoreError) {
                    cleanup.push("Check existing render queue item " + paused[p].index + ". It could not be re-enabled.");
                }
            }
        }

        app.beginUndoGroup(toAME ? "Prepare Marker Regions for AME" : "Queue Marker Regions in AE");
        try {
            if (toAME) {
                // The AME command operates on the entire enabled AE queue.
                for (var i = 1; i <= queue.numItems; i++) {
                    var existing = queue.item(i);
                    if (existing.status === RQItemStatus.QUEUED) {
                        paused.push({
                            index: i, compId: existing.comp.id, path: existing.outputModule(1).file.absoluteURI
                        });
                        existing.render = false;
                        if (existing.status === RQItemStatus.QUEUED) throw new Error("Could not isolate the existing AE queue.");
                    }
                }
            }
            for (var j = 0; j < regions.length; j++) {
                var region = regions[j];
                label = "Marker " + region.index + " (" + region.name + ")";
                var item = queue.items.add(comp);
                var entry = { item: item, path: null };
                added.push(entry);
                setFrameRange(item, comp.frameDuration, region);
                if (region.template !== null && !toAME) item.outputModule(1).applyTemplate(region.template);
                var module = item.outputModule(1);
                // AME chooses the encoding preset and may replace this staging extension.
                var formatKey = toAME ? "ame" : (region.template === null ? "default" : "$" + region.template);
                if (!formats[formatKey]) {
                    formats[formatKey] = toAME ? { extension: ".mp4", sequence: false } : outputFormat(module);
                }
                var destination = outputFile(folder, stems, nextSuffix, region.name, formats[formatKey]);
                module.file = destination;
                var assigned = item.outputModule(1).file;
                if (!assigned || assigned.absoluteURI !== destination.absoluteURI) {
                    throw new Error("AE changed the requested output path.");
                }
                entry.path = assigned.absoluteURI;
                item.render = true;
                if (item.status !== RQItemStatus.QUEUED) throw new Error("AE did not mark the item as queued.");
            }
            label = "";
            if (toAME && queue.canQueueInAME !== true) {
                throw new Error("AE cannot submit the new items to Media Encoder.");
            }
        } catch (error) {
            for (var a = added.length - 1; a >= 0; a--) {
                try {
                    added[a].item.remove();
                } catch (cleanupError) {
                    cleanup.push("Check the incomplete AE batch. An item could not be removed.");
                }
            }
            restoreExisting(queue);
            throw new Error((label ? label + "\n" : "") + [error.message || error.toString()].concat(cleanup).join("\n"));
        } finally {
            app.endUndoGroup();
        }

        if (!toAME) return;
        // Dynamic Link can reopen the render queue. Call it outside the undo
        // group and reacquire queue entries afterward instead of using old objects.
        try {
            queue.queueInAME(startAME);
        } catch (handoffError) {
            cleanup.push(handoffError.message || handoffError.toString());
        } finally {
            var currentQueue = app.project.renderQueue;
            for (var k = 0; k < added.length; k++) {
                var index = firstNewIndex + k;
                if (index > currentQueue.numItems) break;
                try {
                    var staged = currentQueue.item(index);
                    if (staged.status !== RQItemStatus.QUEUED) continue;
                    var stagedFile = staged.outputModule(1).file;
                    if (!stagedFile || stagedFile.absoluteURI !== added[k].path) throw new Error("Queue order changed.");
                    staged.render = false;
                    if (staged.status === RQItemStatus.QUEUED) throw new Error("Item is still queued.");
                } catch (disableError) {
                    cleanup.push("Check AE queue item " + index + ". It could still be enabled.");
                }
            }
            restoreExisting(currentQueue);
        }
        if (cleanup.length) {
            cleanup.push("Check the AME queue before retrying. The handoff may already have occurred.");
            throw new Error(cleanup.join("\n"));
        }
    }

    function build(root) {
        root.orientation = "column";
        root.alignChildren = ["fill", "top"];
        root.margins = 10;
        root.spacing = 7;
        root.minimumSize = [300, 395];

        function row(parent) {
            var group = parent.add("group");
            group.alignChildren = ["left", "center"];
            group.spacing = 6;
            return group;
        }

        function field(parent, type, value, width) {
            var control = parent.add(type, undefined, value);
            control.preferredSize.width = width;
            control.alignment = ["fill", "center"];
            return control;
        }

        var source = row(root);
        var compLabel = field(source, "statictext", "Select a composition", 185);
        var refresh = source.add("button", undefined, "Refresh");
        refresh.helpTip = "Read the active composition and available output templates.";

        root.add("statictext", undefined, "Frame ranges and base names");
        var list = root.add("listbox");
        list.alignment = ["fill", "fill"];
        list.preferredSize = [320, 105];
        list.minimumSize = [200, 55];
        list.helpTip = "Inclusive composition frame range, base output name, and any keyword template override for AE.";

        var settings = root.add("tabbedpanel");
        settings.alignChildren = ["fill", "top"];
        var naming = settings.add("tab", undefined, "Naming");
        naming.alignChildren = ["fill", "top"];
        naming.spacing = 5;
        naming.margins = [8, 15, 8, 8];
        var affixes = row(naming);
        affixes.add("statictext", undefined, "Prefix");
        var prefix = field(affixes, "edittext", "", 58);
        affixes.add("statictext", undefined, "Suffix");
        var suffix = field(affixes, "edittext", "", 58);
        var numbers = row(naming);
        var numbered = numbers.add("checkbox", undefined, "Number");
        numbered.value = true;
        numbers.add("statictext", undefined, "Digits");
        var digits = numbers.add("edittext", undefined, "2");
        digits.characters = 2;
        numbers.add("statictext", undefined, "Separator");
        var separator = numbers.add("edittext", undefined, "_");
        separator.characters = 3;
        var ruleTab = settings.add("tab", undefined, "Keyword Rules");
        ruleTab.alignChildren = ["fill", "top"];
        ruleTab.margins = 8;
        ruleTab.spacing = 4;
        ruleTab.add("statictext", undefined, "First match wins. Blank keywords are ignored.");
        var ruleInputs = [];
        for (var i = 0; i < 4; i++) {
            var controls = row(ruleTab);
            var keyword = field(controls, "edittext", "", 82);
            keyword.helpTip = "Case-insensitive text to match in the marker title.";
            var menu = field(controls, "dropdownlist", ["Use main template"], 176);
            menu.helpTip = "AE output template for this keyword.";
            menu.selection = 0;
            ruleInputs.push({ keyword: keyword, menu: menu, values: [null] });
        }
        settings.selection = naming;

        var output = row(root);
        output.add("statictext", undefined, "AE template");
        var templates = field(output, "dropdownlist", [DEFAULT_TEMPLATE], 180);
        templates.selection = 0;
        templates.helpTip = "Applies to Queue in AE. Adobe Media Encoder uses its own preset.";
        var path = row(root);
        path.add("statictext", undefined, "Folder");
        var folderText = field(path, "edittext", "", 170);
        folderText.helpTip = "Output folder";
        var browse = path.add("button", undefined, "Browse...");
        var actions = row(root);
        var queueAE = field(actions, "button", "Queue in AE", 144);
        var sendAME = field(actions, "button", "Send to AME", 144);
        sendAME.helpTip = "Submit these regions using the last-used AME preset.";
        var startAME = root.add("checkbox", undefined, "Start AME queue after sending");
        startAME.value = false;
        var status = root.add("statictext", undefined, "Click Refresh to preview marker regions.", { multiline: true });
        status.preferredSize = [320, 32];

        var preview = null;
        var previewId = null;
        var previewProjectPath = null;
        var pickedFolder = null;
        var shownRows = 0;
        var PREVIEW_LIMIT = 200;
        var templateCatalog = [];
        var mainOptions = [null];

        function setStatus(message) {
            status.text = message;
        }

        function selectionOf(menu, values) {
            var selected = menu.selection && values[menu.selection.index];
            return typeof selected === "string" ? selected : null;
        }

        function fillTemplateMenu(menu, fallbackLabel, selected) {
            var values = [null];
            menu.removeAll();
            menu.add("item", fallbackLabel);
            menu.selection = 0;
            var found = selected === null;
            for (var i = 0; i < templateCatalog.length; i++) {
                var name = templateCatalog[i];
                values.push(name);
                var choice = menu.add("item", name);
                if (name === selected) {
                    menu.selection = choice;
                    found = true;
                }
            }
            if (!found) {
                values.push(selected);
                menu.selection = menu.add("item", "Unavailable: " + selected);
            }
            return values;
        }

        function planRegions(regions, limit) {
            var digitsText = trim(digits.text);
            if (numbered.value && !/^[1-8]$/.test(digitsText)) throw new Error("Enter a digit count from 1 to 8.");
            var width = Number(digitsText);
            var joiner = separator.text;
            var mainTemplate = selectionOf(templates, mainOptions);
            var rules = readRules();
            var planned = [];
            for (var i = 0; i < limit; i++) {
                var region = regions[i];
                var base = numbered.value ? pad(region.index, width) + joiner + region.name : region.name;
                planned.push({
                    index: region.index, start: region.start, end: region.end,
                    name: cleanName(prefix.text + base + suffix.text),
                    template: templateFor(region.title, mainTemplate, rules)
                });
            }
            return planned;
        }

        function updatePreview() {
            digits.enabled = separator.enabled = numbered.value;
            var count = preview ? preview.regions.length : 0;
            queueAE.enabled = sendAME.enabled = startAME.enabled = count > 0;
            var rows = Math.min(count, PREVIEW_LIMIT);
            var planned = [];
            try {
                if (preview) planned = planRegions(preview.regions, rows);
            } catch (error) {
                setStatus(error.message);
                queueAE.enabled = sendAME.enabled = false;
            }
            if (shownRows !== rows) {
                list.removeAll();
                for (var r = 0; r < rows; r++) list.add("item", "");
                shownRows = rows;
            }
            var mainTemplate = selectionOf(templates, mainOptions);
            for (var i = 0; i < rows; i++) {
                var region = preview.regions[i];
                var first = region.start + preview.displayStart;
                var last = region.end - 1 + preview.displayStart;
                var entry = planned[i];
                var override = entry && entry.template !== mainTemplate ? "  |  " + entry.template : "";
                list.items[i].text = first + (last === first ? "" : "-" + last) + "   " +
                    (entry ? entry.name : region.name) + override;
            }
        }

        function skippedSummary(data) {
            return data.skipped ? " Skipped " + data.skipped + " without frames." : "";
        }

        function loadComp() {
            var comp = activeComp();
            previewId = comp ? comp.id : null;
            previewProjectPath = app.project && app.project.file ? app.project.file.absoluteURI : null;
            preview = comp ? readRegions(comp) : null;
            compLabel.text = comp ? comp.name : "Select a composition";
            compLabel.helpTip = compLabel.text;
            updatePreview();
            return comp;
        }

        refresh.onClick = function () {
            try {
                var comp = loadComp();
                if (!comp) {
                    setStatus("Open or select one composition, then click Refresh.");
                    return;
                }
                var choices = listTemplates(app.project.renderQueue, comp);
                var selected = selectionOf(templates, mainOptions);
                templateCatalog = [];
                for (var i = 0; i < choices.length; i++) {
                    if (!/^_HIDDEN/.test(choices[i])) templateCatalog.push(String(choices[i]));
                }
                mainOptions = fillTemplateMenu(templates, DEFAULT_TEMPLATE, selected);
                for (var j = 0; j < ruleInputs.length; j++) {
                    var input = ruleInputs[j];
                    var choice = selectionOf(input.menu, input.values);
                    input.values = fillTemplateMenu(input.menu, "Use main template", choice);
                }
                updatePreview();
                var count = preview.regions.length;
                setStatus((count ? count + " region(s) ready." : "No marker regions with frames.") +
                    skippedSummary(preview) + (count > PREVIEW_LIMIT ? " Showing first " + PREVIEW_LIMIT + "." : ""));
                if (count && numbered.value && !/^[1-8]$/.test(trim(digits.text))) {
                    setStatus("Enter a digit count from 1 to 8.");
                }
            } catch (error) {
                setStatus("Refresh failed. See After Effects message.");
                alert(error.message || error.toString(), TITLE);
            } finally {
                // Creating a template probe can bring the native Render Queue forward.
                if (root instanceof Window) {
                    root.show();
                    root.active = true;
                }
            }
        };

        function run(toAME) {
            try {
                var comp = activeComp();
                var projectPath = app.project && app.project.file ? app.project.file.absoluteURI : null;
                if (!comp || comp.id !== previewId || comp.name !== compLabel.text || projectPath !== previewProjectPath) {
                    preview = null;
                    previewId = null;
                    compLabel.text = "Refresh composition";
                    updatePreview();
                    setStatus("Active composition changed. Click Refresh.");
                    return;
                }
                // Markers may have been edited after the last preview.
                preview = readRegions(comp);
                updatePreview();
                if (!preview.regions.length) {
                    setStatus("No marker regions with frames." + skippedSummary(preview));
                    return;
                }
                var entered = trim(folderText.text);
                var folder = pickedFolder && pickedFolder.fsName === folderText.text ? pickedFolder : new Folder(entered);
                if (!entered || !folder.exists) {
                    setStatus("Choose an existing output folder.");
                    return;
                }
                var planned = planRegions(preview.regions, preview.regions.length);
                addBatch(app.project.renderQueue, comp, planned, folder, toAME, startAME.value);
                var count = preview.regions.length;
                setStatus((toAME ? "Submitted " + count + " to AME. Check its queue." :
                    "Queued " + count + " in After Effects.") + skippedSummary(preview));
            } catch (error) {
                setStatus("Batch failed. See After Effects message.");
                alert(error.message || error.toString(), TITLE);
            }
        }

        function updateAfterEdit() {
            setStatus(preview && preview.regions.length ? "Review the preview, then queue the batch." :
                "Click Refresh to preview marker regions.");
            updatePreview();
        }

        prefix.onChange = suffix.onChange = digits.onChange = separator.onChange = numbered.onClick =
            templates.onChange = updateAfterEdit;
        function readRules() {
            var rules = [];
            for (var i = 0; i < ruleInputs.length; i++) {
                var input = ruleInputs[i];
                rules.push({
                    keyword: trim(input.keyword.text).toLowerCase(),
                    template: selectionOf(input.menu, input.values)
                });
            }
            return rules;
        }

        for (var r = 0; r < ruleInputs.length; r++) {
            ruleInputs[r].keyword.onChange = ruleInputs[r].menu.onChange = updateAfterEdit;
        }
        browse.onClick = function () {
            var chosen = Folder.selectDialog("Choose an output folder");
            if (chosen) {
                pickedFolder = chosen;
                folderText.text = chosen.fsName;
            }
        };
        queueAE.onClick = function () { run(false); };
        sendAME.onClick = function () {
            if ($.global.markerRegionRenderPending) return;
            // Dynamic Link also needs to run outside the ScriptUI click handler.
            $.global.markerRegionRenderPending = function () {
                try {
                    run(true);
                } finally {
                    delete $.global.markerRegionRenderPending;
                }
            };
            try {
                app.scheduleTask("markerRegionRenderPending()", 10, false);
            } catch (error) {
                delete $.global.markerRegionRenderPending;
                setStatus("Could not schedule the AME handoff.");
                alert(error.message || error.toString(), TITLE);
            }
        };
        updatePreview();
        root.layout.layout(true);
        root.onResizing = root.onResize = function () { this.layout.resize(); };
    }

    var docked = context instanceof Panel;
    var panel = docked ? context : new Window("palette", TITLE, undefined, { resizeable: true });
    build(panel);
    if (!docked) {
        panel.center();
        panel.show();
    }
})(this);
