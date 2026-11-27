import type { Lesson } from "../../os/types";

const lesson: Lesson = {
  id: "01-welcome",
  order: 1,
  title: "Welcome",
  summary: "How the lab works.",
  steps: [
    {
      title: "Welcome to the Cyberswaraj Lab",
      body: () => (
        <>
          <p>
            This is a small computer that runs inside your browser. It has a terminal, a web browser, a file manager,
            a mail app, a torrent client and a wallet. The websites and the network are pretend. The cryptography is
            real: every hash, key and signature here is computed for real, on your machine.
          </p>
          <p>Nothing you do here leaves your browser.</p>
        </>
      ),
    },
    {
      title: "Open an app",
      body: () => (
        <p>
          Apps are in the dock at the bottom and on the desktop. Windows can be moved, resized, minimised and closed.
        </p>
      ),
      tasks: [{ id: "open", text: "Open any app", done: (e) => e.type === "app:opened" }],
    },
  ],
};

export default lesson;
