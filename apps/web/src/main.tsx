// Initial entry point. Codex should implement the application foundation in a dedicated phase.
import React from "react";
import ReactDOM from "react-dom/client";

function App() {
  return (
    <main>
      <h1>LANZO.</h1>
      <p>Ideas into reality.</p>
      <p>Project foundation is ready for implementation.</p>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
