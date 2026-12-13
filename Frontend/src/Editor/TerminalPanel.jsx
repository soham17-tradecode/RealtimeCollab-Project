import { useEffect, useRef, useState, useCallback } from "react";
import { Terminal } from "xterm";
import { FitAddon } from "xterm-addon-fit";
import "xterm/css/xterm.css";
import {
  connectTerminal,
  disconnectTerminal,
  sendTerminalEvent,
} from "../stomp/TerminalSocket";
import "./TerminalPanel.css";

const PROMPT =
  "\x1b[1;36mdeveloper@realtime-ide\x1b[0m:\x1b[1;34m~/workspace\x1b[0m$ ";

export default function TerminalPanel({
  output,
  programInput,
  setProgramInput,
  onRun,
  onStop,
  running,
  selectedFile,
  openTabs = [],
  fileContents = {},
  roomCode,
  user = "Collaborator",
}) {
  const terminalRef = useRef(null);
  const xtermRef = useRef(null);
  const fitAddonRef = useRef(null);

  const [activeTab, setActiveTab] = useState("terminal"); // "terminal" | "output" | "stdin"
  const [isExpanded, setIsExpanded] = useState(false);
  const [terminalHeight, setTerminalHeight] = useState(240);
  const isDragging = useRef(false);

  // Command line state
  const currentLine = useRef("");
  const commandHistory = useRef([]);
  const historyIndex = useRef(-1);

  // Print prompt
  const writePrompt = useCallback(() => {
    if (xtermRef.current) {
      xtermRef.current.write(`\r\n${PROMPT}`);
    }
  }, []);

  // Execute terminal command
  const executeCommand = useCallback(
    (cmd) => {
      const trimmed = cmd.trim();
      if (!trimmed) {
        writePrompt();
        return;
      }

      commandHistory.current.push(trimmed);
      historyIndex.current = commandHistory.current.length;

      const parts = trimmed.split(" ");
      const command = parts[0].toLowerCase();
      const args = parts.slice(1);

      const term = xtermRef.current;
      if (!term) return;

      switch (command) {
        case "help":
          term.writeln("\r\n\x1b[1;32mAvailable Commands:\x1b[0m");
          term.writeln(
            "  \x1b[1;33mclear\x1b[0m           - Clear terminal screen",
          );
          term.writeln(
            "  \x1b[1;33mrun [file]\x1b[0m      - Execute the selected source file",
          );
          term.writeln(
            "  \x1b[1;33mpython3 / pip\x1b[0m   - Use Python and install packages",
          );
          term.writeln(
            "  \x1b[1;33mls, cd, cat, gcc\x1b[0m - Run commands in the room container",
          );
          writePrompt();
          break;

        case "clear":
          term.clear();
          term.write(PROMPT);
          break;

        case "whoami":
          term.writeln(`\r\n\x1b[1;35m${user}\x1b[0m`);
          writePrompt();
          break;

        case "date":
          term.writeln(`\r\n\x1b[0;37m${new Date().toLocaleString()}\x1b[0m`);
          writePrompt();
          break;

        case "echo":
          term.writeln(`\r\n${args.join(" ")}`);
          writePrompt();
          break;

        case "run":
          const fileToRun = args[0] || selectedFile;
          if (!fileToRun) {
            term.writeln(
              "\r\n\x1b[1;31mNo file selected to run. Specify with: run <filename>\x1b[0m",
            );
            writePrompt();
          } else {
            term.writeln(`\r\n\x1b[1;33m⚡ Executing ${fileToRun}...\x1b[0m`);
            if (onRun) {
              onRun();
            } else {
              term.writeln(
                "\x1b[1;31mCode runner is ready. Click Run button or wait for output.\x1b[0m",
              );
            }
          }
          break;

        case "status":
          term.writeln("\r\n\x1b[1;34mSystem Status:\x1b[0m");
          term.writeln(`  Room:       \x1b[1;36m${roomCode}\x1b[0m`);
          term.writeln(`  User:       \x1b[1;35m${user}\x1b[0m`);
          term.writeln(
            `  Active:     \x1b[1;33m${selectedFile || "None"}\x1b[0m`,
          );
          term.writeln(
            `  Runner:     ${running ? "\x1b[1;33mRunning...\x1b[0m" : "\x1b[1;32mIdle\x1b[0m"}`,
          );
          writePrompt();
          break;

        default:
          // Execute ordinary shell commands inside the room's persistent Docker terminal.
          term.write("\r\n");
          const accepted = sendTerminalEvent({
            roomCode,
            sender: user,
            type: "command",
            data: trimmed,
          });
          if (!accepted) {
            term.writeln(
              "\x1b[1;31mTerminal is disconnected. Reconnect to the room and try again.\x1b[0m",
            );
            writePrompt();
          }
          break;
      }
    },
    [
      openTabs,
      selectedFile,
      fileContents,
      user,
      roomCode,
      running,
      onRun,
      writePrompt,
    ],
  );

  // Handle remote broadcasted terminal events
  const handleRemoteEvent = useCallback(
    (event) => {
      if (!event || event.sender === user) return;
      if (xtermRef.current) {
        if (event.type === "input") {
          xtermRef.current.writeln(
            `\r\n\x1b[2;37m[${event.sender}]: ${event.data}\x1b[0m`,
          );
          writePrompt();
        } else if (event.type === "output") {
          xtermRef.current.writeln(`\r\n${event.data}`);
          writePrompt();
        }
      }
    },
    [user, writePrompt],
  );

  // Initialize xterm
  useEffect(() => {
    if (xtermRef.current) return;

    const terminal = new Terminal({
      cursorBlink: true,
      cursorStyle: "bar",
      fontSize: 13,
      fontFamily: "'Fira Code', 'JetBrains Mono', Menlo, Consolas, monospace",
      lineHeight: 1.25,
      convertEol: true,
      theme: {
        background: "#090d16",
        foreground: "#cbd5e1",
        cursor: "#38bdf8",
        selectionBackground: "rgba(99, 102, 241, 0.4)",
        black: "#1e293b",
        red: "#ef4444",
        green: "#10b981",
        yellow: "#f59e0b",
        blue: "#3b82f6",
        magenta: "#ec4899",
        cyan: "#06b6d4",
        white: "#f8fafc",
      },
    });

    const fitAddon = new FitAddon();
    fitAddonRef.current = fitAddon;
    terminal.loadAddon(fitAddon);
    terminal.open(terminalRef.current);

    setTimeout(() => fitAddon.fit(), 50);
    xtermRef.current = terminal;

    // Welcome banner
    terminal.writeln(
      "\x1b[1;36m  ┌──────────────────────────────────────────────────┐\x1b[0m",
    );
    terminal.writeln(
      "\x1b[1;36m  │   ⚡ RealTime Collaborative Terminal v2.0       │\x1b[0m",
    );
    terminal.writeln(
      "\x1b[1;36m  │   Connected to room: \x1b[1;33m" +
        (roomCode || "DEV") +
        "\x1b[1;36m                     │\x1b[0m",
    );
    terminal.writeln(
      "\x1b[1;36m  │   Type \x1b[1;32mhelp\x1b[1;36m for interactive commands or \x1b[1;32mrun\x1b[1;36m to run.  │\x1b[0m",
    );
    terminal.writeln(
      "\x1b[1;36m  └──────────────────────────────────────────────────┘\x1b[0m",
    );
    terminal.write(PROMPT);

    // Keyboard and clipboard input. xterm can deliver an entire pasted block
    // in one onData event, so process input character-by-character.
    terminal.onData((rawData) => {
      if (!rawData) return;

      // Remove xterm bracketed-paste delimiters, if present.
      const data = rawData
        .replace(/\x1b\[200~/g, "")
        .replace(/\x1b\[201~/g, "");

      // Handle arrow keys as complete escape sequences.
      if (data === "\x1b[A" || data === "\x1b[B") {
        if (data === "\x1b[A" && historyIndex.current > 0) {
          historyIndex.current--;
          const previous = commandHistory.current[historyIndex.current] || "";
          currentLine.current = previous;
          terminal.write("\r\x1b[2K" + PROMPT + previous);
        } else if (data === "\x1b[B") {
          if (historyIndex.current < commandHistory.current.length - 1) {
            historyIndex.current++;
            const next = commandHistory.current[historyIndex.current] || "";
            currentLine.current = next;
            terminal.write("\r\x1b[2K" + PROMPT + next);
          } else {
            historyIndex.current = commandHistory.current.length;
            currentLine.current = "";
            terminal.write("\r\x1b[2K" + PROMPT);
          }
        }
        return;
      }

      // Pasted text can contain multiple lines; submit each line on Enter.
      for (let index = 0; index < data.length; index++) {
        const character = data[index];

        if (character === "\r" || character === "\n") {
          if (character === "\r" && data[index + 1] === "\n") index++;
          const command = currentLine.current;
          currentLine.current = "";
          executeCommand(command);
        } else if (character === "\x7f" || character === "\b") {
          if (currentLine.current.length > 0) {
            currentLine.current = currentLine.current.slice(0, -1);
            terminal.write("\b \b");
          }
        } else if (character === "\x03") {
          terminal.writeln("^C");
          currentLine.current = "";
          writePrompt();
        } else if (character === "\x0c") {
          terminal.clear();
          terminal.write(PROMPT + currentLine.current);
        } else if (character >= " " || character.charCodeAt(0) > 127) {
          currentLine.current += character;
          terminal.write(character);
        }
      }
    });

    // Connect real-time collaborative terminal socket
    if (roomCode) {
      connectTerminal(roomCode, handleRemoteEvent);
    }

    return () => {
      disconnectTerminal();
      terminal.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [roomCode, executeCommand, handleRemoteEvent, writePrompt]);

  // Window resize observer
  useEffect(() => {
    const handleResize = () => fitAddonRef.current?.fit();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Sync execution output when changed
  useEffect(() => {
    if (!xtermRef.current || !output) return;

    xtermRef.current.writeln(
      "\r\n\x1b[1;36m--- Program Execution Output ---\x1b[0m",
    );
    output.split("\n").forEach((line) => {
      xtermRef.current.writeln(line);
    });
    writePrompt();
    xtermRef.current.scrollToBottom();
    fitAddonRef.current?.fit();
  }, [output, writePrompt]);

  // Resize Drag Handlers
  const startDrag = (e) => {
    isDragging.current = true;
    document.addEventListener("mousemove", onDrag);
    document.addEventListener("mouseup", stopDrag);
  };

  const onDrag = (e) => {
    if (!isDragging.current) return;
    const newHeight = window.innerHeight - e.clientY - 40;
    if (newHeight >= 120 && newHeight <= 600) {
      setTerminalHeight(newHeight);
      fitAddonRef.current?.fit();
    }
  };

  const stopDrag = () => {
    isDragging.current = false;
    document.removeEventListener("mousemove", onDrag);
    document.removeEventListener("mouseup", stopDrag);
    fitAddonRef.current?.fit();
  };

  const handleCopy = () => {
    if (output) {
      navigator.clipboard.writeText(output);
    } else {
      navigator.clipboard.writeText("Terminal session active.");
    }
  };

  const handleClear = () => {
    if (xtermRef.current) {
      xtermRef.current.clear();
      writePrompt();
    }
  };

  return (
    <div
      className={`realtime-terminal-panel ${isExpanded ? "expanded" : ""}`}
      style={{ height: isExpanded ? "500px" : `${terminalHeight}px` }}
    >
      {/* RESIZE HANDLE */}
      <div className="terminal-resize-bar" onMouseDown={startDrag}>
        <div className="resize-handle-pill"></div>
      </div>

      {/* TERMINAL HEADER */}
      <div className="terminal-header">
        <div className="terminal-tabs">
          <button
            className={`term-tab ${activeTab === "terminal" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("terminal");
              setTimeout(() => fitAddonRef.current?.fit(), 50);
            }}
          >
            <span className="tab-icon">⚡</span>
            <span>Terminal</span>
            <span className="pulse-indicator"></span>
          </button>

          <button
            className={`term-tab ${activeTab === "output" ? "active" : ""}`}
            onClick={() => setActiveTab("output")}
          >
            <span className="tab-icon">▶</span>
            <span>Output</span>
            {running && <span className="running-pill">Running</span>}
          </button>

          <button
            className={`term-tab ${activeTab === "stdin" ? "active" : ""}`}
            onClick={() => setActiveTab("stdin")}
          >
            <span className="tab-icon">⌨</span>
            <span>Program Input</span>
          </button>
        </div>

        <div className="terminal-actions">
          <button
            className="term-btn"
            onClick={handleClear}
            title="Clear Terminal (Ctrl+L)"
          >
            ⊘ Clear
          </button>
          <button className="term-btn" onClick={handleCopy} title="Copy Output">
            📋 Copy
          </button>
          <button
            className="term-btn"
            onClick={() => {
              setIsExpanded(!isExpanded);
              setTimeout(() => fitAddonRef.current?.fit(), 100);
            }}
            title={isExpanded ? "Restore Height" : "Maximize Terminal"}
          >
            {isExpanded ? "🗗 Restore" : "🗖 Expand"}
          </button>
        </div>
      </div>

      {/* TERMINAL CONTENT */}
      <div className="terminal-content-area">
        {/* INTERACTIVE XTERM */}
        <div
          ref={terminalRef}
          className="xterm-container"
          style={{ display: activeTab === "terminal" ? "block" : "none" }}
        />

        {/* STATIC FORMATTED OUTPUT TAB */}
        {activeTab === "output" && (
          <div className="output-scroll-view">
            <pre className="output-pre">
              {output ||
                "No execution output yet. Click 'Run' or type 'run' in the terminal."}
            </pre>
          </div>
        )}

        {/* PROGRAM INPUT (STDIN) TAB */}
        {activeTab === "stdin" && (
          <div className="stdin-view">
            <label className="stdin-label">
              Standard Input (stdin) for execution:
            </label>
            <textarea
              value={programInput}
              onChange={(e) => setProgramInput(e.target.value)}
              placeholder="Enter custom input passed to your program..."
              className="stdin-textarea"
              rows={5}
            />
          </div>
        )}
      </div>
    </div>
  );
}
