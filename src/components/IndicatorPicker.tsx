'use client'

// Indicator picker: templates + saved scripts
import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useApp } from '@/lib/store/app'
import { PINE_TEMPLATES, STARTER_SCRIPT } from '@/lib/pine/examples'
import { t } from '@/lib/i18n'
import { toast } from 'sonner'
import { Search, FileCode, BarChart3, Loader2 } from 'lucide-react'

interface SavedScript {
  id: string
  name: string
  type: string
}

export function IndicatorPicker({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  currentSymbol: string
  currentInterval: string
}) {
  const lang = useApp((s) => s.lang)
  const addIndicator = useApp((s) => s.addIndicator)
  const setTab = useApp((s) => s.setTab)
  const setStudioScript = useApp((s) => s.setStudioScript)
  const [search, setSearch] = useState('')
  const [saved, setSaved] = useState<SavedScript[]>([])
  const [loadingSaved, setLoadingSaved] = useState(false)

  useEffect(() => {
    if (!open) return
    let alive = true
    fetch('/api/scripts')
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return
        setSaved(j.data || [])
        setLoadingSaved(false)
      })
      .catch(() => {
        if (alive) setLoadingSaved(false)
      })
    return () => {
      alive = false
    }
  }, [open])

  const addTemplate = (id: string) => {
    const tpl = PINE_TEMPLATES.find((x) => x.id === id)
    if (!tpl) return
    addIndicator(tpl.name, tpl.code)
    onOpenChange(false)
    toast.success(`${lang === 'fa' ? tpl.nameFa : tpl.name} ${lang === 'fa' ? 'روی چارت فعال شد' : 'added to chart'}`)
  }

  const addSaved = (s: SavedScript, code?: string) => {
    addIndicator(s.name, code ?? '')
    onOpenChange(false)
  }

  const filteredTemplates = PINE_TEMPLATES.filter(
    (tp) =>
      !search ||
      tp.name.toLowerCase().includes(search.toLowerCase()) ||
      tp.nameFa.includes(search)
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] max-w-lg overflow-hidden bg-card sm:rounded-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            <BarChart3 className="h-4 w-4 text-primary" />
            {t('addIndicator', lang)}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {lang === 'fa' ? 'قالب‌ها و اسکریپت‌های ذخیره‌شده را روی چارت اضافه کنید' : 'Add templates or saved scripts to the chart'}
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="templates" className="flex max-h-[60vh] flex-col">
          <TabsList className="grid w-full grid-cols-2 bg-secondary">
            <TabsTrigger value="templates" className="text-xs">{t('templates', lang)}</TabsTrigger>
            <TabsTrigger value="saved" className="text-xs">{t('savedScripts', lang)}</TabsTrigger>
          </TabsList>

          <TabsContent value="templates" className="mt-2 flex min-h-0 flex-col gap-2 overflow-y-auto pe-1">
            <div className="relative">
              <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('searchSymbol', lang)}
                className="h-9 bg-secondary ps-8 text-xs"
              />
            </div>
            {filteredTemplates.map((tpl) => (
              <button
                key={tpl.id}
                onClick={() => addTemplate(tpl.id)}
                className="flex flex-col items-start gap-0.5 rounded-lg bg-secondary/60 p-2.5 text-start transition-colors hover:bg-secondary"
              >
                <span className="flex w-full items-center justify-between text-xs font-semibold">
                  <span>{lang === 'fa' ? tpl.nameFa : tpl.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${
                      tpl.kind === 'strategy'
                        ? 'bg-orange-500/15 text-orange-400'
                        : 'bg-blue-500/15 text-blue-400'
                    }`}
                  >
                    {tpl.kind === 'strategy' ? (lang === 'fa' ? 'استراتژی' : 'Strategy') : lang === 'fa' ? 'اندیکاتور' : 'Indicator'}
                  </span>
                </span>
                <span className="text-[11px] text-muted-foreground" dir="ltr">
                  {lang === 'fa' ? tpl.descriptionFa : tpl.description}
                </span>
              </button>
            ))}
            {filteredTemplates.length === 0 && (
              <p className="py-6 text-center text-xs text-muted-foreground">{t('na', lang)}</p>
            )}
          </TabsContent>

          <TabsContent value="saved" className="mt-2 flex min-h-0 flex-col gap-2 overflow-y-auto pe-1">
            <button
              onClick={() => {
                addIndicator('My Indicator', STARTER_SCRIPT)
                onOpenChange(false)
              }}
              className="flex items-center gap-2 rounded-lg bg-primary/10 p-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
            >
              <FileCode className="h-4 w-4" />
              {t('newScript', lang)} (starter)
            </button>
            <button
              onClick={() => {
                setTab('studio')
                onOpenChange(false)
              }}
              className="rounded-lg bg-secondary/60 p-2 text-[11px] text-muted-foreground transition-colors hover:bg-secondary"
            >
              {lang === 'fa' ? '← رفتن به استودیو پاین' : '← Open Pine Studio'}
            </button>
            {loadingSaved ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : saved.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                {lang === 'fa' ? 'اسکریپتی ذخیره نشده — از استودیو بسازید' : 'No saved scripts — create one in Pine Studio'}
              </p>
            ) : (
              saved.map((s) => (
                <button
                  key={s.id}
                  onClick={async () => {
                    try {
                      const res = await fetch(`/api/scripts/${s.id}`)
                      const j = await res.json()
                      if (j.data?.code) {
                        addIndicator(j.data.name || s.name, j.data.code)
                        onOpenChange(false)
                      }
                    } catch {}
                  }}
                  className="flex items-center justify-between rounded-lg bg-secondary/60 p-2.5 text-start transition-colors hover:bg-secondary"
                >
                  <span className="text-xs font-medium">{s.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] ${
                      s.type === 'strategy' ? 'bg-orange-500/15 text-orange-400' : 'bg-blue-500/15 text-blue-400'
                    }`}
                  >
                    {s.type}
                  </span>
                </button>
              ))
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
