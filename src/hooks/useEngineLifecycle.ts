import { useEffect, useRef, useState } from 'react';
import {
  type StockfishDownloadProgress,
  stockfishService,
} from '../services/stockfishEngine';
import type { EngineVariant } from '../types/chess';

interface UseEngineLifecycleOptions {
  desiredVariant: EngineVariant;
  onEngineReady: (activeVariant: EngineVariant) => void;
}

export function useEngineLifecycle({
  desiredVariant,
  onEngineReady,
}: UseEngineLifecycleOptions) {
  const [engineStatus, setEngineStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [activeEngineName, setActiveEngineName] = useState<string>('Stockfish');
  const [activeEngineVariant, setActiveEngineVariant] = useState<EngineVariant>(desiredVariant);
  const [engineFallbackNotice, setEngineFallbackNotice] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<StockfishDownloadProgress>(() =>
    stockfishService.getDownloadProgress()
  );

  const bootInitializedRef = useRef<boolean>(false);
  const onEngineReadyRef = useRef(onEngineReady);

  useEffect(() => {
    onEngineReadyRef.current = onEngineReady;
  }, [onEngineReady]);

  useEffect(() => {
    return stockfishService.subscribeDownloadProgress(setDownloadProgress);
  }, []);

  useEffect(() => {
    let active = true;
    const isInitialBoot = !bootInitializedRef.current;
    bootInitializedRef.current = true;

    setEngineStatus('loading');
    setEngineError(null);
    setEngineFallbackNotice(null);

    const shouldReuseBoot =
      isInitialBoot ||
      (stockfishService.hasBooted() && stockfishService.getVariant() === desiredVariant);

    const bootPromise = shouldReuseBoot
      ? stockfishService.ensureReady(desiredVariant)
      : stockfishService.switchVariant(desiredVariant);

    bootPromise
      .then(({ activeVariant, engineName, fellBack }) => {
        if (!active) return;
        setActiveEngineVariant(activeVariant);
        setActiveEngineName(engineName);
        if (fellBack) {
          setEngineFallbackNotice(
            `Gagal memuat ${
              desiredVariant === 'sf19-full'
                ? 'Stockfish 19 Full NNUE (CDN 99 MB)'
                : desiredVariant
            }; otomatis menggunakan fallback lokal (${activeVariant}).`
          );
        }
        setEngineStatus('ready');
        onEngineReadyRef.current(activeVariant);
      })
      .catch((err) => {
        if (!active) return;
        setEngineStatus('error');
        setEngineError(
          err instanceof Error ? err.message : 'Gagal memuat Stockfish WebAssembly.'
        );
      });

    return () => {
      active = false;
    };
  }, [desiredVariant]);

  return {
    engineStatus,
    engineError,
    activeEngineName,
    activeEngineVariant,
    engineFallbackNotice,
    downloadProgress,
  };
}
