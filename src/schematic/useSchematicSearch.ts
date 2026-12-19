import { useCallback, useMemo, useRef, useState } from 'react';
import {
  findSchematicMatches,
  focusCameraOnMatch,
  type SchematicSearchMatch,
} from './schematicSearch';
import type { CustomSymbolDef, SchematicSheet } from './types';
import type { SchScreenSize, SchematicCamera } from './viewport';

interface UseSchematicSearchOpts {
  readonly sheet: SchematicSheet | undefined;
  readonly customSymbols: Readonly<Record<string, CustomSymbolDef>>;
  readonly wireNetMap: Readonly<Record<string, string>>;
  readonly sizeRef: React.MutableRefObject<SchScreenSize>;
  readonly applyCamera: (cam: SchematicCamera) => void;
  readonly setSelectedIds: (ids: readonly string[]) => void;
  readonly setHighlightedNet: (net: string | null) => void;
}

export function useSchematicSearch({
  sheet,
  customSymbols,
  wireNetMap,
  sizeRef,
  applyCamera,
  setSelectedIds,
  setHighlightedNet,
}: UseSchematicSearchOpts) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);

  const matches = useMemo(
    () => findSchematicMatches(sheet, customSymbols, wireNetMap, searchQuery),
    [sheet, customSymbols, wireNetMap, searchQuery],
  );

  const focusMatch = useCallback(
    (match: SchematicSearchMatch | undefined) => {
      if (!match) return;
      if (match.kind === 'instance' && match.instanceId) {
        setHighlightedNet(null);
        setSelectedIds([match.instanceId]);
      } else if (match.kind === 'net' && match.netName) {
        setSelectedIds([]);
        setHighlightedNet(match.netName);
      }
      applyCamera(focusCameraOnMatch(match.bbox, sizeRef.current));
    },
    [applyCamera, setHighlightedNet, setSelectedIds, sizeRef],
  );

  const onSearchChange = useCallback(
    (q: string) => {
      setSearchQuery(q);
      setSearchIndex(0);
      const next = findSchematicMatches(sheet, customSymbols, wireNetMap, q);
      if (next[0]) focusMatch(next[0]);
      else if (!q.trim()) setHighlightedNet(null);
    },
    [customSymbols, focusMatch, setHighlightedNet, sheet, wireNetMap],
  );

  const stepSearch = useCallback(
    (delta: 1 | -1) => {
      if (matches.length === 0) return;
      const nextIdx = (searchIndex + delta + matches.length) % matches.length;
      setSearchIndex(nextIdx);
      focusMatch(matches[nextIdx]);
    },
    [focusMatch, matches, searchIndex],
  );

  const clearSearch = useCallback(() => {
    setSearchQuery('');
    setSearchIndex(0);
    setHighlightedNet(null);
  }, [setHighlightedNet]);

  const focusSearchInput = useCallback(() => {
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  }, []);

  return {
    searchInputRef,
    searchQuery,
    searchIndex,
    searchCount: matches.length,
    onSearchChange,
    stepSearch,
    clearSearch,
    focusSearchInput,
  };
}
