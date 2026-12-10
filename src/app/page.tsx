"use client";

import React from "react";
import { QapProvider, useQap } from "@/context/QapContext";
import { TacticalShell } from "@/components/TacticalShell";
import { SalaInstrucaoTab } from "@/components/SalaInstrucaoTab";
import { FlashcardsTab } from "@/components/FlashcardsTab";
import { SabatinaTab } from "@/components/SabatinaTab";
import { ImportadorTab } from "@/components/ImportadorTab";

function QapWorkspace() {
  const { activeTab } = useQap();

  return (
    <TacticalShell>
      {activeTab === "instrucao" && <SalaInstrucaoTab />}
      {activeTab === "flashcards" && <FlashcardsTab />}
      {activeTab === "sabatina" && <SabatinaTab />}
      {activeTab === "importar" && <ImportadorTab />}
    </TacticalShell>
  );
}

export default function HomePage() {
  return (
    <QapProvider>
      <QapWorkspace />
    </QapProvider>
  );
}
