import { useState, useRef, useEffect } from 'react';
import './App.css';

function parseStructured(text) {
  const lines = text.replace(/\*\*/g, "").replace(/\\n/g, "\n").split("\n");
  const sections = [];
  let current = { heading: null, bullets: [] };
  let activeBullet = null;

  const flushBullet = () => {
    if (activeBullet !== null) { current.bullets.push(activeBullet.trim()); activeBullet = null; }
  };
  const flushSection = () => {
    flushBullet();
    if (current.heading !== null || current.bullets.length > 0) sections.push(current);
  };
  const isHeading = (t) => t.endsWith(":") && t.split(" ").length <= 6;

  for (const line of lines) {
    const headerMatch = line.match(/^###\s+(.+)/);
    const bulletMatch = line.match(/^\s*(?:[•\-\*]|\d+\.)\s+(.+)/);

    if (headerMatch) {
      flushSection();
      current = { heading: headerMatch[1].replace(/:$/, "").trim(), bullets: [] };
    } else if (bulletMatch) {
      const raw = bulletMatch[1];
      const inlineHeader = raw.match(/^(.+?)\s*###\s+(.+)$/);
      if (inlineHeader) {
        flushBullet();
        if (inlineHeader[1].trim()) current.bullets.push(inlineHeader[1].trim());
        flushSection();
        current = { heading: inlineHeader[2].replace(/:$/, "").trim(), bullets: [] };
      } else if (isHeading(raw)) {
        flushSection();
        current = { heading: raw.replace(/:$/, "").trim(), bullets: [] };
      } else {
        flushBullet();
        activeBullet = raw;
      }
    } else if (activeBullet !== null && line.trim()) {
      activeBullet += " " + line.trim();
    }
  }
  flushSection();
  return sections;
}

function AnswerBox({ text }) {
  const sections = parseStructured(text);
  const hasHeadings = sections.some(s => s.heading !== null);

  if (!hasHeadings) {
    const flat = sections.flatMap(s => s.bullets);
    return (
      <div className="answer-box">
        {flat.length > 1 ? <ul>{flat.map((b, i) => <li key={i}>{b}</li>)}</ul> : <p>{text}</p>}
      </div>
    );
  }

  return (
    <div className="answer-box">
      {sections.map((s, i) => (
        <div key={i} className="answer-section">
          {s.heading && <p className="section-heading">{s.heading}</p>}
          {s.bullets.length > 0 && <ul>{s.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>}
        </div>
      ))}
    </div>
  );
}

function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedFile, setSelectedFile] = useState(null);
  const [loadedChapters, setLoadedChapters] = useState([]);
  const [uploadStatus, setUploadStatus] = useState("");

  const [query, setQuery] = useState("");
  const [history, setHistory] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [streamingAnswer, setStreamingAnswer] = useState("");
  const [loading, setLoading] = useState(false);

  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [history, streamingAnswer]);

  const handleFileChange = (e) => {
    setSelectedFile(e.target.files[0]);
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setUploadStatus("Select a PDF first.");
      return;
    }
    const formData = new FormData();
    formData.append("file", selectedFile);
    setUploadStatus("Uploading...");
    try {
      const response = await fetch("http://localhost:8000/upload", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      setLoadedChapters((prev) => [...prev, data.chapter]);
      setUploadStatus(`Loaded ${data.chunks} chunks`);
    } catch (err) {
      setUploadStatus("Upload failed. Is the server running?");
    }
  };

  const handleAsk = async () => {
    if (!query.trim() || loading) return;

    const question = query.trim();
    setCurrentQuestion(question);
    setQuery("");
    setStreamingAnswer("");
    setLoading(true);

    try {
      const response = await fetch("http://localhost:8000/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: question,
          history: history.slice(-3),
        }),
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const token = decoder.decode(value);
        accumulated += token;
        setStreamingAnswer(accumulated);
      }

      const finalAnswer = accumulated.trim() || "No response received. Check that the model is loaded in Ollama.";
      setHistory((prev) => [...prev, { question, answer: finalAnswer }]);
    } catch (err) {
      setHistory((prev) => [...prev, { question, answer: "Error: could not reach the server." }]);
    } finally {
      setCurrentQuestion("");
      setStreamingAnswer("");
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleAsk();
  };

  const isLanding = history.length === 0 && !currentQuestion;

  const inputBar = (
    <div className="input-bar">
      <input
        type="text"
        className="query-input"
        placeholder="Ask a question..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKeyDown}
      />
      <button className="btn-ask" onClick={handleAsk} disabled={loading}>
        {loading ? "..." : "➤"}
      </button>
    </div>
  );

  return (
    <div className="app-container">

      {/* Sidebar */}
      <div className={`sidebar ${sidebarOpen ? "open" : "closed"}`}>
        <button className="toggle-btn" onClick={() => setSidebarOpen(!sidebarOpen)}>
          <span className="hamburger" />
          <span className="hamburger" />
          <span className="hamburger" />
        </button>

        {sidebarOpen && (
          <div className="sidebar-content">
            <p className="sidebar-label">Load a chapter</p>

            <label className="file-label">
              {selectedFile ? selectedFile.name : "Choose PDF..."}
              <input type="file" accept=".pdf" onChange={handleFileChange} hidden />
            </label>

            <button className="btn-upload" onClick={handleUpload}>
              Load Chapter
            </button>

            {uploadStatus && <p className="status-msg">{uploadStatus}</p>}

            {loadedChapters.length > 0 && (
              <div className="chapter-list">
                <p className="sidebar-label" style={{ marginTop: "20px" }}>Loaded</p>
                <ul>
                  {loadedChapters.map((ch, i) => (
                    <li key={i}>{ch}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main area */}
      <div className={`main ${isLanding ? "landing" : ""}`}>

        {isLanding ? (
          <div className="landing-center">
            <div className="welcome">
              <h1>Textbook Tutor</h1>
              <p>Making your textbook a little more approachable</p>
            </div>
            {inputBar}
          </div>
        ) : (
          <>
            <div className="conversation">
              {history.map((item, i) => (
                <div key={i} className="turn">
                  <div className="user-bubble">{item.question}</div>
                  <div className="answer-area">
                    <p className="mode-label">Explanation</p>
                    <AnswerBox text={item.answer} />
                  </div>
                </div>
              ))}

              {currentQuestion && (
                <div className="turn">
                  <div className="user-bubble">{currentQuestion}</div>
                  {loading && !streamingAnswer ? (
                    <div className="loading-area"><div className="dot-pulse" /></div>
                  ) : (
                    <div className="answer-area">
                      <p className="mode-label">Explanation</p>
                      <div className="answer-box"><p>{streamingAnswer}</p></div>
                    </div>
                  )}
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            <div className="input-wrapper">
              {inputBar}
            </div>
          </>
        )}

      </div>
    </div>
  );
}

export default App;
