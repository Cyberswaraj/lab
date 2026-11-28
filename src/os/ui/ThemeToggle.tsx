import { useState } from "react";
import { setTheme } from "../theme";
import { Button, Icon } from "./kit";

export function ThemeToggle() {
  const [light, setLight] = useState(() => document.documentElement.dataset.theme === "light");
  return (
    <Button
      variant="ghost"
      size="sm"
      className="theme-toggle"
      icon={<Icon.sun />}
      aria-pressed={light}
      onClick={() => {
        setTheme(light ? "dark" : "light");
        setLight(!light);
      }}
    >
      Light theme
    </Button>
  );
}
