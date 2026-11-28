"use client"

import { Toaster as Sonner, ToasterProps } from "sonner"
// use the app's own theme store (next-themes is not mounted in this app)
import { useApp } from "@/lib/store/app"

const Toaster = ({ ...props }: ToasterProps) => {
  const theme = useApp((s) => s.theme)

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="top-center"
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
