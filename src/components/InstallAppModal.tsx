"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Download, Laptop, Share2, Smartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [platform, setPlatform] = useState<"ios" | "android" | "desktop">("desktop");

  useEffect(() => {
    if (typeof window === "undefined") return;

    const ua = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(ua)) {
      setPlatform("ios");
    } else if (/android/.test(ua)) {
      setPlatform("android");
    } else {
      setPlatform("desktop");
    }

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
    if (standalone) {
      setIsInstalled(true);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const triggerNativeInstall = async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!deferredPrompt) return "unavailable";
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
    return choice.outcome;
  };

  return {
    canNativeInstall: Boolean(deferredPrompt),
    isInstalled,
    platform,
    triggerNativeInstall,
  };
}

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  canNativeInstall: boolean;
  isInstalled: boolean;
  platform: "ios" | "android" | "desktop";
  onNativeInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

export function InstallAppModal({
  open,
  onClose,
  canNativeInstall,
  isInstalled,
  platform,
  onNativeInstall,
}: InstallAppModalProps) {
  const [installFeedback, setInstallFeedback] = useState("");

  if (!open) return null;

  const handleInstallNow = async () => {
    const res = await onNativeInstall();
    if (res === "accepted") {
      setInstallFeedback("QAP Tutor instalado com sucesso! O ícone já está disponível no seu aparelho.");
    } else if (res === "dismissed") {
      setInstallFeedback("Instalação cancelada. Você pode instalar novamente quando quiser.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg tactical-card p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-tactical-border pb-3">
          <div className="flex items-center gap-3">
            <img
              src="/icons/logo.png"
              alt="Emblema QAP Tutor"
              className="h-11 w-11 shrink-0 rounded-full object-cover border border-tactical-sand/70 bg-[#11140F]"
            />
            <div>
              <h2 className="font-tactical text-base font-bold uppercase tracking-wider text-tactical-sand">
                Instalar QAP Tutor
              </h2>
              <p className="text-[11px] text-tactical-muted">Desktop & Celular (PWA)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de instalação"
            className="min-h-[40px] min-w-[40px] rounded border border-tactical-border bg-[#11140F] flex items-center justify-center text-tactical-muted hover:text-tactical-text"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isInstalled ? (
          <div className="rounded bg-tactical-radar/15 border border-tactical-radar p-4 flex items-center gap-3 text-sm text-tactical-radar">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <div>
              <p className="font-tactical font-bold uppercase">Aplicativo já instalado!</p>
              <p className="text-xs text-tactical-text mt-0.5">
                Você já está usando o QAP Tutor em modo aplicativo nativo.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {canNativeInstall && (
              <div className="rounded-lg bg-tactical-sand/15 border border-tactical-sand p-4 space-y-2.5 text-center">
                <p className="text-sm font-medium text-tactical-text">
                  Seu navegador está pronto para instalar o <strong>QAP Tutor</strong> como um
                  aplicativo com ícone próprio!
                </p>
                <button
                  type="button"
                  onClick={handleInstallNow}
                  className="w-full min-h-[50px] px-5 rounded-lg bg-tactical-sand hover:bg-tactical-sandLight text-[#11140F] font-tactical font-bold text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-sandGlow touch-manipulation select-none"
                >
                  <Download className="w-5 h-5" />
                  Instalar Aplicativo Agora (1 Clique)
                </button>
              </div>
            )}

            {installFeedback && (
              <p className="text-xs text-tactical-radar bg-[#11140F] border border-tactical-radar/40 rounded px-3 py-2">
                {installFeedback}
              </p>
            )}

            {/* Desktop Instructions */}
            <div
              className={`rounded-lg border p-3.5 space-y-1.5 ${
                platform === "desktop"
                  ? "border-tactical-sand/70 bg-[#171D14]"
                  : "border-tactical-border bg-[#141911]"
              }`}
            >
              <h3 className="font-tactical text-xs font-bold uppercase tracking-wider text-tactical-sand flex items-center gap-1.5">
                <Laptop className="w-4 h-4" />
                No Computador (Windows / Mac — Chrome ou Edge)
              </h3>
              <ol className="text-xs text-tactical-text/90 space-y-1 list-decimal list-inside leading-relaxed">
                <li>
                  Clique no ícone de <strong>Instalar</strong> (computador com seta para baixo) no
                  canto direito da barra de endereços do Chrome ou Edge.
                </li>
                <li>
                  Confirme em <strong>Instalar</strong> — o QAP Tutor abre em janela própria e cria
                  atalho na Área de Trabalho e Menu Iniciar!
                </li>
                <li>
                  No Windows, você também pode clicar duas vezes em{" "}
                  <code className="text-tactical-sand">Criar Atalho App no Desktop.bat</code> na
                  pasta do projeto.
                </li>
              </ol>
            </div>

            {/* Android Instructions */}
            <div
              className={`rounded-lg border p-3.5 space-y-1.5 ${
                platform === "android"
                  ? "border-tactical-sand/70 bg-[#171D14]"
                  : "border-tactical-border bg-[#141911]"
              }`}
            >
              <h3 className="font-tactical text-xs font-bold uppercase tracking-wider text-tactical-radar flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" />
                No Celular Android (Google Chrome)
              </h3>
              <ol className="text-xs text-tactical-text/90 space-y-1 list-decimal list-inside leading-relaxed">
                <li>Abra o link do QAP Tutor no Google Chrome do celular.</li>
                <li>
                  Toque nos <strong>3 pontinhos (⋮)</strong> no canto superior direito e escolha{" "}
                  <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.
                </li>
              </ol>
            </div>

            {/* iOS Instructions */}
            <div
              className={`rounded-lg border p-3.5 space-y-1.5 ${
                platform === "ios"
                  ? "border-tactical-sand/70 bg-[#171D14]"
                  : "border-tactical-border bg-[#141911]"
              }`}
            >
              <h3 className="font-tactical text-xs font-bold uppercase tracking-wider text-tactical-sandLight flex items-center gap-1.5">
                <Share2 className="w-4 h-4" />
                No iPhone / iPad (Safari)
              </h3>
              <ol className="text-xs text-tactical-text/90 space-y-1 list-decimal list-inside leading-relaxed">
                <li>Abra o link do QAP Tutor no navegador <strong>Safari</strong>.</li>
                <li>
                  Toque no botão <strong>Compartilhar (quadrado com seta para cima)</strong> na barra
                  inferior.
                </li>
                <li>
                  Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
                </li>
              </ol>
            </div>

            <div className="rounded bg-[#11140F] border border-tactical-border/70 p-3 text-[11px] text-tactical-muted leading-relaxed">
              <strong className="text-tactical-sand">Dica para usar no Celular com Microfone:</strong>{" "}
              Celulares exigem <strong>HTTPS</strong> para instalar PWA e liberar o microfone.
              Publicando gratuitamente na <strong>Vercel</strong> (com 1 comando{" "}
              <code className="text-tactical-sand">npx vercel</code>), você recebe seu link{" "}
              <code>https://...vercel.app</code> para instalar no PC e no celular em qualquer lugar!
            </div>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded bg-tactical-sand text-[#11140F] font-tactical font-bold text-xs uppercase tracking-wider"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
