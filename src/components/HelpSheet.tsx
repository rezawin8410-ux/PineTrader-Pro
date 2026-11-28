// HelpSheet — first-run / onboarding quick-start overlay (bilingual)
'use client'

import { useApp } from '@/lib/store/app'
import { t } from '@/lib/i18n'
import { Sparkles, Github, CheckCircle2 } from 'lucide-react'

const STEPS = ['helpStep1', 'helpStep2', 'helpStep3', 'helpStep4', 'helpStep5'] as const

export function HelpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const lang = useApp((s) => s.lang)
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onClick={onClose}>
      <div
        className="flex max-h-[85vh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-xl bg-card p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
            <Sparkles className="h-4 w-4 text-primary" />
          </span>
          <h3 className="text-sm font-bold">{t('helpTitle', lang)}</h3>
          <a
            href="https://github.com/rezawin8410-ux/PineTrader-Pro"
            target="_blank"
            rel="noreferrer"
            className="ms-auto flex items-center gap-1 rounded-md bg-secondary px-2 py-1 text-[10px] font-medium text-muted-foreground hover:text-foreground"
            dir="ltr"
          >
            <Github className="h-3 w-3" />
            {t('helpRepo', lang)}
          </a>
        </div>

        <div className="flex flex-col gap-2">
          {STEPS.map((key, i) => (
            <div key={key} className="flex items-start gap-2 rounded-lg bg-secondary/40 p-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p className="text-[12px] leading-5">{t(key, lang)}</p>
            </div>
          ))}
        </div>

        <button
          onClick={onClose}
          className="rounded-md bg-primary py-2 text-xs font-bold text-white hover:bg-primary/90"
        >
          {lang === 'fa' ? 'متوجه شدم' : 'Got it'}
        </button>
      </div>
    </div>
  )
}
