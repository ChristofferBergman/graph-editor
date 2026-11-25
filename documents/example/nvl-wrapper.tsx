import { tokens } from '@neo4j-ndl/base';
import type { Tooltip } from '@neo4j-ndl/react';
import { IconButtonArray, LoadingSpinner, useNeedleTheme } from '@neo4j-ndl/react';
import {
  FitToScreenIcon,
  LassoIcon,
  MagnifyingGlassMinusIconOutline,
  MagnifyingGlassPlusIconOutline,
  SelectIcon,
  SquareDashIcon,
} from '@neo4j-ndl/react/icons';
import type { Cluster, HitTargets, NVL, Node, Relationship } from '@neo4j-nvl/base';
import { InteractiveNvlWrapper, type InteractiveNvlWrapperProps } from '@neo4j-nvl/react';
import { DEFAULT_RELATIONSHIP_COLOR } from '@nx/state';
import { NvlControlButton } from '@nx/ui-primitives/nvl-control-button';
import cn from 'classnames';
import { xor } from 'lodash-es';
import type { ReactNode } from 'react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { isMac } from '../utils';

type TooltipProps = React.ComponentProps<typeof Tooltip>;
export type TooltipPlacement = TooltipProps['placement'];

const GESTURES = ['single', 'box', 'lasso'] as const;
export type Gesture = (typeof GESTURES)[number];

const isMultiSelectKeyPressed = (evt: MouseEvent): boolean => (!isMac && evt.ctrlKey) || (isMac && evt.metaKey);

const targetIsTextInput = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || ['INPUT', 'TEXTAREA'].includes(target.tagName);
};

const isEditingText = (e: KeyboardEvent): boolean => {
  return targetIsTextInput(e.target);
};

const isClickingOnTextInput = (e: MouseEvent): boolean => {
  return targetIsTextInput(e.target);
};

const useKeyboardGesture = (gestureKey: string, setGesture: () => void, disabled: boolean) => {
  const handleKeyDown = useCallback(
    (evt: KeyboardEvent) => {
      if (!isEditingText(evt) && !disabled) {
        const upperKey = evt.key.toUpperCase();
        if (upperKey === gestureKey) {
          setGesture();
        }
      }
    },
    [disabled, gestureKey, setGesture],
  );

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);
};

const NON_BREAKING_SPACE = '\u00A0';
const TOOLTIP_PLACEMENT_RIGHT: TooltipProps['placement'] = 'right';

type GestureButtonBasicProps = {
  active: boolean;
  disabled?: boolean;
  tooltipPlacement?: TooltipProps['placement'];
};

type SingleGestureButtonProps = GestureButtonBasicProps & {
  disableKeyboardShortcuts?: boolean;
  setSingleGesture: () => void;
};
export const NvlWrapperSingleSelect = ({
  active,
  disabled = false,
  disableKeyboardShortcuts = false,
  setSingleGesture,
  tooltipPlacement = TOOLTIP_PLACEMENT_RIGHT,
}: SingleGestureButtonProps) => {
  const GESTURE_KEY = 'V';
  const tipContent = disableKeyboardShortcuts
    ? 'Individual Select'
    : `Individual Select ${NON_BREAKING_SPACE} ${GESTURE_KEY}`;
  useKeyboardGesture(GESTURE_KEY, setSingleGesture, disabled || disableKeyboardShortcuts);

  return (
    <NvlControlButton
      testid="gesture-individual-select"
      active={active}
      disabled={disabled}
      ariaLabel="Individual Select Button"
      tipContent={tipContent}
      onClick={() => {
        setSingleGesture();
      }}
      placement={tooltipPlacement}
    >
      <SelectIcon />
    </NvlControlButton>
  );
};

type BoxGestureButtonProps = GestureButtonBasicProps & {
  disableKeyboardShortcuts?: boolean;
  setBoxGesture: () => void;
};
export const NvlWrapperBoxSelect = ({
  active,
  disabled = false,
  disableKeyboardShortcuts = false,
  setBoxGesture,
  tooltipPlacement = TOOLTIP_PLACEMENT_RIGHT,
}: BoxGestureButtonProps) => {
  const GESTURE_KEY = 'B';
  const tipContent = disableKeyboardShortcuts ? 'Box Select' : `Box Select ${NON_BREAKING_SPACE} ${GESTURE_KEY}`;
  useKeyboardGesture(GESTURE_KEY, setBoxGesture, disabled || disableKeyboardShortcuts);

  return (
    <NvlControlButton
      testid="gesture-box-select"
      disabled={disabled}
      active={active}
      ariaLabel="Box Select Button"
      tipContent={tipContent}
      onClick={() => {
        setBoxGesture();
      }}
      placement={tooltipPlacement}
    >
      <SquareDashIcon
        htmlAttributes={{
          'aria-label': 'Box Select',
        }}
      />
    </NvlControlButton>
  );
};

type LassoGestureButtonProps = GestureButtonBasicProps & {
  disableKeyboardShortcuts?: boolean;
  setLassoGesture: () => void;
};
export const NvlWrapperLassoSelect = ({
  active,
  disabled = false,
  disableKeyboardShortcuts = false,
  setLassoGesture,
  tooltipPlacement = TOOLTIP_PLACEMENT_RIGHT,
}: LassoGestureButtonProps) => {
  const GESTURE_KEY = 'L';
  const tipContent = disableKeyboardShortcuts ? 'Lasso Select' : `Lasso Select ${NON_BREAKING_SPACE} ${GESTURE_KEY}`;
  useKeyboardGesture(GESTURE_KEY, setLassoGesture, disabled || disableKeyboardShortcuts);

  return (
    <NvlControlButton
      testid="gesture-lasso-select"
      disabled={disabled}
      active={active}
      ariaLabel="Lasso Select Button"
      tipContent={tipContent}
      onClick={() => {
        setLassoGesture();
      }}
      placement={tooltipPlacement}
    >
      <LassoIcon />
    </NvlControlButton>
  );
};

type ControlsProps = {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  orientation?: 'vertical' | 'horizontal';
};

export const NvlWrapperControls = ({ children, className, style, orientation = 'vertical' }: ControlsProps) => {
  return (
    <IconButtonArray isFloating orientation={orientation} className={className} style={style}>
      {children}
    </IconButtonArray>
  );
};

export type NvlZoomControlsProps = {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomToFit: () => void;
  disabled?: boolean;
  tooltipPlacement?: TooltipPlacement;
};

export const NvlZoomControls = ({
  onZoomIn,
  onZoomOut,
  onZoomToFit,
  disabled = false,
  tooltipPlacement = 'top',
}: NvlZoomControlsProps) => {
  return (
    <>
      <NvlControlButton
        disabled={disabled}
        ariaLabel="Zoom in"
        tipContent="Zoom in"
        onClick={onZoomIn}
        placement={tooltipPlacement}
      >
        <MagnifyingGlassPlusIconOutline />
      </NvlControlButton>
      <NvlControlButton
        disabled={disabled}
        ariaLabel="Zoom out"
        tipContent="Zoom out"
        onClick={onZoomOut}
        placement={tooltipPlacement}
      >
        <MagnifyingGlassMinusIconOutline />
      </NvlControlButton>
      <NvlControlButton
        disabled={disabled}
        ariaLabel="Zoom to fit"
        tipContent="Zoom to fit"
        onClick={onZoomToFit}
        placement={tooltipPlacement}
      >
        <FitToScreenIcon />
      </NvlControlButton>
    </>
  );
};

type NvlWrapperProps = {
  interactiveWrapperProps: InteractiveNvlWrapperProps;
  nvlRef: React.RefObject<NVL | null>;
  gesture: Gesture;
  setGesture: (gesture: Gesture) => void;
  selected: { nodeIds: string[]; relationshipIds: string[] };
  setSelected: (nodeIds: string[], relationshipIds: string[]) => void;
  children?: React.ReactNode | null;
  drawIsAllowed?: boolean;
  disableMultiselection?: boolean;
  disableDragging?: boolean;
  // If is in loading state, disable all interactions and show loading spinner
  isLoading?: boolean;
};

export const NvlWrapper = ({
  interactiveWrapperProps,
  nvlRef,
  gesture,
  children,
  selected,
  setSelected,
  drawIsAllowed = false,
  disableMultiselection = false,
  disableDragging = false,
  isLoading = false,
}: NvlWrapperProps) => {
  const { theme } = useNeedleTheme();

  const [dragActive, setDragActive] = useState(false);
  const [drawActive, setDrawActive] = useState(false);
  const [panOverride, setPanOverride] = useState(false);
  const [key, setKey] = useState(0);

  const handleKeyDown = useCallback(
    (evt: KeyboardEvent) => {
      if (isEditingText(evt)) {
        return;
      }
      if (evt.key === ' ' && (gesture === 'box' || gesture === 'lasso')) {
        setPanOverride(true);
      }
    },
    [gesture],
  );

  const handleKeyUp = useCallback((evt: KeyboardEvent) => {
    if (isEditingText(evt)) {
      return;
    }
    if (evt.key === ' ') {
      setPanOverride(false);
    }
  }, []);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keyup', handleKeyUp);
    };
  }, [handleKeyDown, handleKeyUp]);

  useEffect(() => {
    setKey((prevKey) => prevKey + 1);
  }, [theme]);

  const { mouseEventCallbacks = {} } = interactiveWrapperProps;
  const {
    onBoxSelect: originalBoxSelect,
    onLassoSelect: originalOnLassoSelect,
    onLassoStarted,
    onBoxStarted,
    onPan,
    onHover,
    onHoverNodeMargin,
    onNodeClick: originalOnNodeClick,
    onRelationshipClick: originalOnRelationshipClick,
    onClusterClick: originalOnClusterClick,
    onDragStart: originalOnDragStart,
    onDragEnd: originalOnDragEnd,
    onDrawEnded: originalOnDrawEnded,
    onDrawStarted: originalOnDrawStarted,
    onCanvasClick: originalOnCanvasClick,
    onNodeDoubleClick: originalOnNodeDoubleClick,
    onRelationshipDoubleClick: originalOnRelationshipDoubleClick,
  } = mouseEventCallbacks;
  const enableBox =
    !disableMultiselection && gesture === 'box' && !panOverride && !dragActive && !drawActive && !isLoading;
  const enableLasso =
    !disableMultiselection && gesture === 'lasso' && !panOverride && !dragActive && !drawActive && !isLoading;
  const enabledPan = (gesture === 'single' || panOverride) && !isLoading;
  const enableSelect = !panOverride && !isLoading;
  const enableDraw = !dragActive && drawIsAllowed && !isLoading;

  const onCanvasClick = useCallback(
    (evt: MouseEvent) => {
      if (isClickingOnTextInput(evt)) {
        return;
      }

      // Clear selection
      setSelected([], []);

      if (typeof originalOnCanvasClick === 'function') {
        originalOnCanvasClick(evt);
      }
    },
    [originalOnCanvasClick, setSelected],
  );

  const onDragStart = useCallback(
    (draggedNodes: Node[], evt: MouseEvent) => {
      setDragActive(true);

      // Update Selection
      const draggedNodeIds = draggedNodes.map((n) => n.id);
      if (selected.nodeIds.length === 0 || isMultiSelectKeyPressed(evt)) {
        setSelected(draggedNodeIds, selected.relationshipIds);
        return;
      }
      setSelected(draggedNodeIds, selected.relationshipIds);

      if (typeof originalOnDragStart === 'function') {
        originalOnDragStart(draggedNodes, evt);
      }
    },
    [setSelected, originalOnDragStart, selected],
  );

  const onDragEnd = useCallback(
    (draggedNodes: Node[], evt: MouseEvent) => {
      if (typeof originalOnDragEnd === 'function') {
        originalOnDragEnd(draggedNodes, evt);
      }
      setDragActive(false);
    },
    [originalOnDragEnd],
  );

  const onDrawStarted = useCallback(
    (evt: MouseEvent) => {
      if (drawIsAllowed) {
        setDrawActive(true);
      }

      if (typeof originalOnDrawStarted === 'function') {
        originalOnDrawStarted(evt);
      }
    },
    [drawIsAllowed, originalOnDrawStarted],
  );

  const onDrawEnded = useCallback(
    (newRelationshipToAdd: Relationship | null, newTargetNodeToAdd: Node | null, event: MouseEvent) => {
      if (typeof originalOnDrawEnded === 'function') {
        originalOnDrawEnded(newRelationshipToAdd, newTargetNodeToAdd, event);
      }
      setDrawActive(false);
    },
    [originalOnDrawEnded],
  );

  const onNodeClick = useCallback(
    (node: Node, hitElements: HitTargets, evt: MouseEvent) => {
      if (isClickingOnTextInput(evt)) {
        return;
      }

      if (isMultiSelectKeyPressed(evt)) {
        // if not selected, add to selection, otherwise deselect
        const nodeIsSelected = selected.nodeIds.includes(node.id);
        if (nodeIsSelected) {
          const newSelectedNodeIds = selected.nodeIds.filter((id) => id !== node.id);
          setSelected(newSelectedNodeIds, selected.relationshipIds);
        } else {
          const newSelectedNodeIds = [...selected.nodeIds, node.id];
          setSelected(newSelectedNodeIds, selected.relationshipIds);
        }
      } else {
        setSelected([node.id], []);
      }
      if (typeof originalOnNodeClick === 'function') {
        originalOnNodeClick(node, hitElements, evt);
      }
    },
    [setSelected, selected, originalOnNodeClick],
  );

  const onRelationshipClick = useCallback(
    (relationship: Relationship, hitElements: HitTargets, evt: MouseEvent) => {
      if (isClickingOnTextInput(evt)) {
        return;
      }

      if (isMultiSelectKeyPressed(evt)) {
        // if not selected, add to selection, otherwise deselect
        const relationshipIsSelected = selected.relationshipIds.includes(relationship.id);
        if (relationshipIsSelected) {
          const newSelectedRelIds = selected.relationshipIds.filter((id) => id !== relationship.id);
          setSelected(selected.nodeIds, newSelectedRelIds);
        } else {
          const newSelectedRelIds = [...selected.relationshipIds, relationship.id];
          setSelected(selected.nodeIds, newSelectedRelIds);
        }
      } else {
        setSelected([], [relationship.id]);
      }
      if (typeof originalOnRelationshipClick === 'function') {
        originalOnRelationshipClick(relationship, hitElements, evt);
      }
    },
    [setSelected, selected, originalOnRelationshipClick],
  );

  const onClusterClick = useCallback(
    (cluster: Cluster, hitElements: HitTargets, evt: MouseEvent) => {
      if (isClickingOnTextInput(evt)) {
        return;
      }

      if (isMultiSelectKeyPressed(evt)) {
        setSelected(xor(selected.nodeIds, cluster.nodeIds), selected.relationshipIds);
      } else {
        setSelected(cluster.nodeIds, []);
      }
      if (typeof originalOnClusterClick === 'function') {
        originalOnClusterClick(cluster, hitElements, evt);
      }
    },
    [setSelected, selected, originalOnClusterClick],
  );

  const onNodeDoubleClick = useCallback(
    (node: Node, hitElements: HitTargets, evt: MouseEvent) => {
      if (isClickingOnTextInput(evt)) {
        return;
      }
      if (typeof originalOnNodeDoubleClick === 'function') {
        originalOnNodeDoubleClick(node, hitElements, evt);
      }
    },
    [originalOnNodeDoubleClick],
  );

  const onRelationshipDoubleClick = useCallback(
    (relationship: Relationship, hitElements: HitTargets, evt: MouseEvent) => {
      if (isClickingOnTextInput(evt)) {
        return;
      }
      if (typeof originalOnRelationshipDoubleClick === 'function') {
        originalOnRelationshipDoubleClick(relationship, hitElements, evt);
      }
    },
    [originalOnRelationshipDoubleClick],
  );

  const onMultiSelect = useCallback(
    (nodes: Node[], rels: Relationship[], evt: MouseEvent) => {
      const nodeIds = nodes.map((n) => n.id);
      const relationshipIds = rels.map((r) => r.id);
      if (isMultiSelectKeyPressed(evt)) {
        // Toggle selection: items that are already selected should be removed from selection,
        // those that are not should be added
        const currentlySelectedNodeIds = selected.nodeIds;
        const currentlySelectedRelIds = selected.relationshipIds;

        const newSelectedNodeIds = xor(currentlySelectedNodeIds, nodeIds);
        const newSelectedRelIds = xor(currentlySelectedRelIds, relationshipIds);

        setSelected(newSelectedNodeIds, newSelectedRelIds);
      } else {
        // REPLACE selection
        setSelected(nodeIds, relationshipIds);
      }
    },
    [setSelected, selected],
  );

  const onLassoSelect = useCallback(
    ({ nodes, rels }: { nodes: Node[]; rels: Relationship[] }, evt: MouseEvent) => {
      onMultiSelect(nodes, rels, evt);
      if (typeof originalOnLassoSelect === 'function') {
        originalOnLassoSelect({ nodes, rels }, evt);
      }
    },
    [onMultiSelect, originalOnLassoSelect],
  );

  const onBoxSelect = useCallback(
    ({ nodes, rels }: { nodes: Node[]; rels: Relationship[] }, evt: MouseEvent) => {
      onMultiSelect(nodes, rels, evt);
      if (typeof originalBoxSelect === 'function') {
        originalBoxSelect({ nodes, rels }, evt);
      }
    },
    [onMultiSelect, originalBoxSelect],
  );

  const toggledMouseEventCallbacks = useMemo(
    () => ({
      ...mouseEventCallbacks,
      onNodeDoubleClick: enableSelect ? onNodeDoubleClick : false,
      onRelationshipDoubleClick: enableSelect ? onRelationshipDoubleClick : false,
      onNodeClick: enableSelect ? onNodeClick : false,
      onRelationshipClick: enableSelect ? onRelationshipClick : false,
      onClusterClick: enableSelect ? onClusterClick : false,
      onBoxSelect: enableBox ? onBoxSelect : false,
      onLassoSelect: enableLasso ? onLassoSelect : false,
      onBoxStarted: enableBox ? onBoxStarted : false,
      onLassoStarted: enableLasso ? onLassoStarted : false,
      onPan: enabledPan ? onPan : false,
      onHover: enableSelect ? onHover : false,
      onDragStart: enableSelect && !disableDragging ? onDragStart : false,
      onDragEnd: enableSelect && !disableDragging ? onDragEnd : false,
      onDrawEnded: enableDraw ? onDrawEnded : false,
      onDrawStarted: enableDraw ? onDrawStarted : false,
      onHoverNodeMargin: enableDraw ? onHoverNodeMargin : false,
      onCanvasClick: enableSelect ? onCanvasClick : false,
    }),
    [
      mouseEventCallbacks,
      enableSelect,
      onNodeDoubleClick,
      onRelationshipDoubleClick,
      onNodeClick,
      onRelationshipClick,
      onClusterClick,
      enableBox,
      onBoxSelect,
      enableLasso,
      onLassoSelect,
      onBoxStarted,
      onLassoStarted,
      enabledPan,
      onPan,
      onHover,
      disableDragging,
      onDragStart,
      onDragEnd,
      enableDraw,
      onDrawEnded,
      onDrawStarted,
      onHoverNodeMargin,
      onCanvasClick,
    ],
  );

  const { nvlOptions } = interactiveWrapperProps;
  const { bg, border } = tokens.theme[theme].color.neutral;
  const transitionTime = tokens.motion.duration.slow;
  return (
    <>
      <div className="h-full" key={key}>
        <div
          className={cn(
            'h-full',
            !isLoading && `transition-opacity delay-[${transitionTime}] duration-[${transitionTime}] ease-in`,
            panOverride && 'cursor-grab',
            isLoading && 'opacity-0',
          )}
        >
          <InteractiveNvlWrapper
            {...interactiveWrapperProps}
            nvlOptions={{
              ...nvlOptions,
              styling: {
                selectedInnerBorderColor: bg.default,
                defaultRelationshipColor: DEFAULT_RELATIONSHIP_COLOR,
                dropShadowColor: border.weak,
                ...nvlOptions?.styling,
              },
            }}
            ref={nvlRef}
            mouseEventCallbacks={toggledMouseEventCallbacks}
          />
        </div>
        {children}
      </div>
      {isLoading && (
        <div className="absolute left-0 top-0 flex h-full w-full items-center justify-center bg-neutral-bg-default opacity-50">
          <LoadingSpinner size="large" />
        </div>
      )}
    </>
  );
};
