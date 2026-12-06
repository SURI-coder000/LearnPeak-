import React, { useMemo, useRef, useState } from 'react';
import { Highlighter, PenTool, Trash2 } from 'lucide-react';
import type {
  ArrowDrawCommand,
  CircleDrawCommand,
  DrawCommand,
  GraphDrawCommand,
  LessonStep,
  LineDrawCommand,
  RectDrawCommand,
  TextDrawCommand,
} from '../types/lesson';
import {
  clientToSvgCoords,
  pointsToSmoothSvgPath,
  shouldAppendPoint,
  type AnnotationStroke,
  type AnnotationTool,
} from '../utils/annotations';
import { computeGraphData } from '../utils/graphMath';
import {
  sketchArrowPaths,
  sketchCirclePath,
  sketchLinePath,
  sketchRectPath,
} from '../utils/sketchPath';

interface WhiteboardProps {
  title: string;
  steps: LessonStep[];
  currentStepIndex: number;
  replayNonce: number;
  annotations: AnnotationStroke[];
  onAddAnnotation: (stroke: AnnotationStroke) => void;
  onClearAnnotations: () => void;
}

const PEN_SWATCHES = [
  { label: 'Cobalt ink', color: '#1D4ED8' },
  { label: 'Charcoal ink', color: '#1C1F26' },
  { label: 'Vermilion ink', color: '#DC2626' },
];

const HIGHLIGHTER_SWATCHES = [
  { label: 'Yellow highlighter', color: '#FACC15' },
  { label: 'Mint highlighter', color: '#4ADE80' },
  { label: 'Sky highlighter', color: '#60A5FA' },
];

const DEFAULT_INK = '#1C1F26';

/**
 * Splits a string into balanced lines that fit comfortably within maxCharsPerLine.
 */
function wrapSvgText(text: string, maxCharsPerLine: number): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length <= 1) return [text.trim()];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 4);
}

interface DrawElementProps {
  command: DrawCommand;
  animate: boolean;
  delayMs: number;
  seed: number;
}

const TextElement: React.FC<{
  cmd: TextDrawCommand;
  animate: boolean;
  delayMs: number;
}> = ({ cmd, animate, delayMs }) => {
  const fontSize = cmd.size ?? 22;
  const maxWidth = Math.max(180, 960 - cmd.x);
  const approxCharWidth = fontSize * 0.5;
  const maxChars = Math.max(20, Math.floor(maxWidth / approxCharWidth));
  const lines = wrapSvgText(cmd.content, maxChars);

  return (
    <text
      x={cmd.x}
      y={cmd.y}
      fill={cmd.color || DEFAULT_INK}
      fontSize={fontSize}
      fontWeight={fontSize >= 25 ? 700 : 500}
      fontFamily={fontSize >= 25 ? 'var(--font-display)' : 'var(--font-sans)'}
      className={animate ? 'animate-chalk-fade' : undefined}
      style={
        animate
          ? ({ '--draw-delay': `${delayMs}ms` } as React.CSSProperties)
          : undefined
      }
    >
      {lines.map((line, i) => (
        <tspan key={i} x={cmd.x} dy={i === 0 ? 0 : fontSize * 1.3}>
          {line}
        </tspan>
      ))}
    </text>
  );
};

const LineElement: React.FC<{
  cmd: LineDrawCommand;
  animate: boolean;
  delayMs: number;
  seed: number;
}> = ({ cmd, animate, delayMs, seed }) => {
  const { path, length } = useMemo(
    () => sketchLinePath(cmd.x1, cmd.y1, cmd.x2, cmd.y2, seed),
    [cmd.x1, cmd.y1, cmd.x2, cmd.y2, seed]
  );
  const stroke = cmd.color || DEFAULT_INK;
  const midX = (cmd.x1 + cmd.x2) / 2;
  const midY = (cmd.y1 + cmd.y2) / 2;

  return (
    <g>
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animate ? 'animate-chalk-stroke' : undefined}
        style={
          animate
            ? ({
                '--path-length': length,
                '--draw-delay': `${delayMs}ms`,
                '--draw-duration': `${Math.min(850, Math.max(360, length * 1.4))}ms`,
              } as React.CSSProperties)
            : undefined
        }
      />
      {cmd.label && (
        <text
          x={midX}
          y={midY - 10}
          textAnchor="middle"
          fill={stroke}
          stroke="#FFFEFA"
          strokeWidth={5}
          paintOrder="stroke"
          fontSize={16}
          fontWeight={600}
          fontFamily="var(--font-sans)"
          className={animate ? 'animate-chalk-fade' : undefined}
          style={
            animate
              ? ({ '--draw-delay': `${delayMs + 220}ms` } as React.CSSProperties)
              : undefined
          }
        >
          {cmd.label}
        </text>
      )}
    </g>
  );
};

const ArrowElement: React.FC<{
  cmd: ArrowDrawCommand;
  animate: boolean;
  delayMs: number;
  seed: number;
}> = ({ cmd, animate, delayMs, seed }) => {
  const arrow = useMemo(
    () => sketchArrowPaths(cmd.x1, cmd.y1, cmd.x2, cmd.y2, seed),
    [cmd.x1, cmd.y1, cmd.x2, cmd.y2, seed]
  );
  const stroke = cmd.color || '#1D4ED8';
  const shaftDuration = Math.min(780, Math.max(320, arrow.shaftLength * 1.6));
  const labelX = arrow.midX + arrow.normalX * 16;
  const labelY = arrow.midY + arrow.normalY * 16 - 4;

  return (
    <g>
      <path
        d={arrow.shaftPath}
        fill="none"
        stroke={stroke}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animate ? 'animate-chalk-stroke' : undefined}
        style={
          animate
            ? ({
                '--path-length': arrow.shaftLength,
                '--draw-delay': `${delayMs}ms`,
                '--draw-duration': `${shaftDuration}ms`,
              } as React.CSSProperties)
            : undefined
        }
      />
      <path
        d={arrow.headPath}
        fill="none"
        stroke={stroke}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animate ? 'animate-chalk-stroke' : undefined}
        style={
          animate
            ? ({
                '--path-length': arrow.headLength,
                '--draw-delay': `${delayMs + Math.round(shaftDuration * 0.72)}ms`,
                '--draw-duration': '240ms',
              } as React.CSSProperties)
            : undefined
        }
      />
      {cmd.label && (
        <text
          x={Math.max(70, Math.min(930, labelX))}
          y={Math.max(30, Math.min(575, labelY))}
          textAnchor="middle"
          fill={stroke}
          stroke="#FFFEFA"
          strokeWidth={5}
          paintOrder="stroke"
          fontSize={16}
          fontWeight={600}
          fontFamily="var(--font-sans)"
          className={animate ? 'animate-chalk-fade' : undefined}
          style={
            animate
              ? ({ '--draw-delay': `${delayMs + 260}ms` } as React.CSSProperties)
              : undefined
          }
        >
          {cmd.label}
        </text>
      )}
    </g>
  );
};

const RectElement: React.FC<{
  cmd: RectDrawCommand;
  animate: boolean;
  delayMs: number;
  seed: number;
}> = ({ cmd, animate, delayMs, seed }) => {
  const shape = useMemo(
    () => sketchRectPath(cmd.x, cmd.y, cmd.width, cmd.height, seed),
    [cmd.x, cmd.y, cmd.width, cmd.height, seed]
  );
  const stroke = cmd.color || '#1D4ED8';
  const fill = cmd.fill || '#EFF6FF';
  const maxChars = Math.max(10, Math.floor((cmd.width - 24) / 10));
  const lines = cmd.label ? wrapSvgText(cmd.label, maxChars) : [];
  const cx = cmd.x + cmd.width / 2;
  const cy = cmd.y + cmd.height / 2;
  const lineHeight = 22;
  const startY = cy - ((lines.length - 1) * lineHeight) / 2 + 6;

  return (
    <g>
      <path
        d={shape.fillPath}
        fill={fill}
        fillOpacity={0.85}
        className={animate ? 'animate-chalk-fill' : undefined}
        style={
          animate
            ? ({ '--fill-delay': `${delayMs + 160}ms` } as React.CSSProperties)
            : undefined
        }
      />
      <path
        d={shape.strokePath}
        fill="none"
        stroke={stroke}
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animate ? 'animate-chalk-stroke' : undefined}
        style={
          animate
            ? ({
                '--path-length': shape.length,
                '--draw-delay': `${delayMs}ms`,
                '--draw-duration': '640ms',
              } as React.CSSProperties)
            : undefined
        }
      />
      {lines.length > 0 && (
        <text
          x={cx}
          y={startY}
          textAnchor="middle"
          fill={DEFAULT_INK}
          fontSize={18}
          fontWeight={600}
          fontFamily="var(--font-sans)"
          className={animate ? 'animate-chalk-fade' : undefined}
          style={
            animate
              ? ({ '--draw-delay': `${delayMs + 240}ms` } as React.CSSProperties)
              : undefined
          }
        >
          {lines.map((line, i) => (
            <tspan key={i} x={cx} dy={i === 0 ? 0 : lineHeight}>
              {line}
            </tspan>
          ))}
        </text>
      )}
    </g>
  );
};

const CircleElement: React.FC<{
  cmd: CircleDrawCommand;
  animate: boolean;
  delayMs: number;
  seed: number;
}> = ({ cmd, animate, delayMs, seed }) => {
  const shape = useMemo(
    () => sketchCirclePath(cmd.cx, cmd.cy, cmd.r, seed),
    [cmd.cx, cmd.cy, cmd.r, seed]
  );
  const stroke = cmd.color || '#0F766E';
  const fill = cmd.fill || '#F0FDFA';
  const maxChars = Math.max(8, Math.floor((cmd.r * 1.6) / 9.5));
  const lines = cmd.label ? wrapSvgText(cmd.label, maxChars) : [];
  const lineHeight = 20;
  const startY = cmd.cy - ((lines.length - 1) * lineHeight) / 2 + 5;

  return (
    <g>
      <path
        d={shape.fillPath}
        fill={fill}
        fillOpacity={0.85}
        className={animate ? 'animate-chalk-fill' : undefined}
        style={
          animate
            ? ({ '--fill-delay': `${delayMs + 160}ms` } as React.CSSProperties)
            : undefined
        }
      />
      <path
        d={shape.strokePath}
        fill="none"
        stroke={stroke}
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animate ? 'animate-chalk-stroke' : undefined}
        style={
          animate
            ? ({
                '--path-length': shape.length,
                '--draw-delay': `${delayMs}ms`,
                '--draw-duration': '600ms',
              } as React.CSSProperties)
            : undefined
        }
      />
      {lines.length > 0 && (
        <text
          x={cmd.cx}
          y={startY}
          textAnchor="middle"
          fill={DEFAULT_INK}
          fontSize={16}
          fontWeight={600}
          fontFamily="var(--font-sans)"
          className={animate ? 'animate-chalk-fade' : undefined}
          style={
            animate
              ? ({ '--draw-delay': `${delayMs + 220}ms` } as React.CSSProperties)
              : undefined
          }
        >
          {lines.map((line, i) => (
            <tspan key={i} x={cmd.cx} dy={i === 0 ? 0 : lineHeight}>
              {line}
            </tspan>
          ))}
        </text>
      )}
    </g>
  );
};

const GraphElement: React.FC<{
  cmd: GraphDrawCommand;
  animate: boolean;
  delayMs: number;
}> = ({ cmd, animate, delayMs }) => {
  const graph = useMemo(
    () =>
      computeGraphData(cmd.expression, cmd.xRange, cmd.yRange, {
        x: cmd.x,
        y: cmd.y,
        width: cmd.width,
        height: cmd.height,
      }),
    [cmd.expression, cmd.xRange, cmd.yRange, cmd.x, cmd.y, cmd.width, cmd.height]
  );

  const curveColor = cmd.color || '#1D4ED8';
  const { bounds, axisX, axisY, xTicks, yTicks, curveSegments, totalCurveLength } = graph;

  return (
    <g
      data-testid="whiteboard-graph"
      data-expression={cmd.expression}
      className={animate ? 'animate-chalk-fade' : undefined}
      style={
        animate
          ? ({ '--draw-delay': `${delayMs}ms` } as React.CSSProperties)
          : undefined
      }
    >
      {/* Clean graph backdrop panel */}
      <rect
        x={bounds.x - 16}
        y={bounds.y - 16}
        width={bounds.width + 32}
        height={bounds.height + 36}
        rx={12}
        fill="#FFFFFF"
        fillOpacity={0.92}
        stroke="#E2DFD7"
        strokeWidth={1.5}
      />

      {/* Grid lines */}
      {xTicks.map((t, idx) => (
        <line
          key={`xg-${idx}`}
          x1={t.pos}
          y1={bounds.y}
          x2={t.pos}
          y2={bounds.y + bounds.height}
          stroke="#E5E7EB"
          strokeWidth={1}
          strokeDasharray="4 4"
        />
      ))}
      {yTicks.map((t, idx) => (
        <line
          key={`yg-${idx}`}
          x1={bounds.x}
          y1={t.pos}
          x2={bounds.x + bounds.width}
          y2={t.pos}
          stroke="#E5E7EB"
          strokeWidth={1}
          strokeDasharray="4 4"
        />
      ))}

      {/* X and Y axes */}
      <line
        x1={bounds.x}
        y1={axisY}
        x2={bounds.x + bounds.width}
        y2={axisY}
        stroke="#334155"
        strokeWidth={2}
      />
      <line
        x1={axisX}
        y1={bounds.y}
        x2={axisX}
        y2={bounds.y + bounds.height}
        stroke="#334155"
        strokeWidth={2}
      />

      {/* Axis labels x & y */}
      <text
        x={bounds.x + bounds.width - 4}
        y={axisY - 8}
        textAnchor="end"
        fontSize={14}
        fontFamily="var(--font-mono)"
        fontWeight={500}
        fill="#334155"
      >
        x
      </text>
      <text
        x={axisX + 10}
        y={bounds.y + 14}
        fontSize={14}
        fontFamily="var(--font-mono)"
        fontWeight={500}
        fill="#334155"
      >
        y
      </text>

      {/* Tick numbers */}
      {xTicks.map((t, idx) => (
        <g key={`xt-${idx}`}>
          <line
            x1={t.pos}
            y1={axisY - 4}
            x2={t.pos}
            y2={axisY + 4}
            stroke="#475569"
            strokeWidth={1.5}
          />
          {t.value !== 0 && (
            <text
              x={t.pos}
              y={Math.min(bounds.y + bounds.height + 15, axisY + 18)}
              textAnchor="middle"
              fontSize={12}
              fontFamily="var(--font-mono)"
              fill="#64748B"
            >
              {t.label}
            </text>
          )}
        </g>
      ))}
      {yTicks.map((t, idx) => (
        <g key={`yt-${idx}`}>
          <line
            x1={axisX - 4}
            y1={t.pos}
            x2={axisX + 4}
            y2={t.pos}
            stroke="#475569"
            strokeWidth={1.5}
          />
          {t.value !== 0 && (
            <text
              x={Math.max(bounds.x - 6, axisX - 8)}
              y={t.pos + 4}
              textAnchor="end"
              fontSize={12}
              fontFamily="var(--font-mono)"
              fill="#64748B"
            >
              {t.label}
            </text>
          )}
        </g>
      ))}

      {/* Mathjs Computed Curve */}
      {curveSegments.map((seg, idx) => (
        <path
          key={`seg-${idx}`}
          d={seg}
          fill="none"
          stroke={curveColor}
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={animate ? 'animate-chalk-stroke' : undefined}
          style={
            animate
              ? ({
                  '--path-length': totalCurveLength,
                  '--draw-delay': `${delayMs + 220}ms`,
                  '--draw-duration': '950ms',
                } as React.CSSProperties)
              : undefined
          }
        />
      ))}

      {/* Expression caption with subtle halo so curves never obscure it */}
      <text
        x={bounds.x + bounds.width - 8}
        y={bounds.y + 18}
        textAnchor="end"
        fontSize={15}
        fontWeight={600}
        fontFamily="var(--font-mono)"
        fill={curveColor}
        stroke="#FFFFFF"
        strokeWidth={6}
        paintOrder="stroke"
      >
        {cmd.label || `y = ${cmd.expression}`}
      </text>
    </g>
  );
};

const RenderDrawCommand: React.FC<DrawElementProps> = ({
  command,
  animate,
  delayMs,
  seed,
}) => {
  switch (command.type) {
    case 'text':
      return <TextElement cmd={command} animate={animate} delayMs={delayMs} />;
    case 'line':
      return <LineElement cmd={command} animate={animate} delayMs={delayMs} seed={seed} />;
    case 'arrow':
      return <ArrowElement cmd={command} animate={animate} delayMs={delayMs} seed={seed} />;
    case 'rect':
      return <RectElement cmd={command} animate={animate} delayMs={delayMs} seed={seed} />;
    case 'circle':
      return <CircleElement cmd={command} animate={animate} delayMs={delayMs} seed={seed} />;
    case 'graph':
      return <GraphElement cmd={command} animate={animate} delayMs={delayMs} />;
  }
};

export const Whiteboard: React.FC<WhiteboardProps> = ({
  title,
  steps,
  currentStepIndex,
  replayNonce,
  annotations,
  onAddAnnotation,
  onClearAnnotations,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [activeTool, setActiveTool] = useState<AnnotationTool>('none');
  const [penColor, setPenColor] = useState(PEN_SWATCHES[0].color);
  const [highlighterColor, setHighlighterColor] = useState(HIGHLIGHTER_SWATCHES[0].color);
  const [draftStroke, setDraftStroke] = useState<AnnotationStroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  // Determine which steps remain visible on the current sheet (from latest clearBoard up to currentStepIndex)
  const { startStepIndex, visibleSteps } = useMemo(() => {
    let start = 0;
    for (let i = currentStepIndex; i >= 0; i--) {
      if (steps[i]?.clearBoard) {
        start = i;
        break;
      }
    }
    return {
      startStepIndex: start,
      visibleSteps: steps.slice(start, currentStepIndex + 1),
    };
  }, [steps, currentStepIndex]);

  const toggleTool = (tool: 'pen' | 'highlighter') => {
    setActiveTool((prev) => (prev === tool ? 'none' : tool));
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === 'none') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const svg = svgRef.current;
    if (!svg) return;

    const pt = clientToSvgCoords(e.clientX, e.clientY, svg.getBoundingClientRect());
    activePointerIdRef.current = e.pointerId;
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events may not support capture
    }

    const isHighlighter = activeTool === 'highlighter';
    setDraftStroke({
      id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tool: activeTool,
      color: isHighlighter ? highlighterColor : penColor,
      strokeWidth: isHighlighter ? 22 : 3.5,
      opacity: isHighlighter ? 0.38 : 0.94,
      points: [pt],
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draftStroke || activePointerIdRef.current !== e.pointerId) return;
    const svg = svgRef.current;
    if (!svg) return;

    const pt = clientToSvgCoords(e.clientX, e.clientY, svg.getBoundingClientRect());
    setDraftStroke((prev) => {
      if (!prev) return null;
      const last = prev.points[prev.points.length - 1];
      if (!shouldAppendPoint(last, pt)) return prev;
      return { ...prev, points: [...prev.points, pt] };
    });
  };

  const finishStroke = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draftStroke || activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      svgRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was not set
    }
    onAddAnnotation(draftStroke);
    setDraftStroke(null);
  };

  const totalAnnotations = annotations.length + (draftStroke ? 1 : 0);
  const activeSwatches = activeTool === 'highlighter' ? HIGHLIGHTER_SWATCHES : PEN_SWATCHES;
  const currentSwatchColor = activeTool === 'highlighter' ? highlighterColor : penColor;

  return (
    <div className="overflow-hidden rounded-2xl border border-[#DFDCD2] bg-[#FFFEFA] shadow-xs">
      {/* Subtle Board Header Strip */}
      <div className="flex items-center justify-between gap-4 border-b border-[#ECE9E0] bg-[#FAF9F5] px-4 py-2.5 sm:px-5">
        <h2 className="truncate font-display text-base font-semibold text-[#1C1F26] sm:text-lg">
          {title}
        </h2>
        <span className="font-mono text-xs font-medium text-[#5C6270] tabular-nums whitespace-nowrap shrink-0">
          Step {currentStepIndex + 1} / {steps.length}
        </span>
      </div>

      {/* Responsive Fixed 1000x600 Paper Whiteboard Canvas */}
      <div className="whiteboard-paper relative w-full aspect-[5/3]">
        <svg
          ref={svgRef}
          data-testid="whiteboard-svg"
          data-step-index={currentStepIndex}
          data-active-tool={activeTool}
          viewBox="0 0 1000 600"
          role="img"
          aria-label={`Whiteboard illustration for ${title}, step ${currentStepIndex + 1} of ${steps.length}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`block h-full w-full select-none ${
            activeTool !== 'none' ? 'cursor-crosshair touch-none' : ''
          }`}
        >
          <defs>
            {/* Subtle ink organic edge filter */}
            <filter id="chalkline-ink" x="-2%" y="-2%" width="104%" height="104%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.035"
                numOctaves="2"
                result="noise"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="noise"
                scale="1.1"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>

          {/* Faint notebook margin guide line */}
          <line
            x1={38}
            y1={20}
            x2={38}
            y2={580}
            stroke="#F1D5D5"
            strokeWidth={1.2}
            opacity={0.75}
          />

          {/* AI-Driven Animated Lesson Layer */}
          <g filter="url(#chalkline-ink)">
            {visibleSteps.map((step, offset) => {
              const absoluteStepIndex = startStepIndex + offset;
              const isCurrentStep = absoluteStepIndex === currentStepIndex;

              return (
                <g
                  key={
                    isCurrentStep
                      ? `step-active-${absoluteStepIndex}-${replayNonce}`
                      : `step-settled-${absoluteStepIndex}`
                  }
                  opacity={isCurrentStep ? 1 : 0.92}
                >
                  {step.draw.map((cmd, cmdIdx) => (
                    <RenderDrawCommand
                      key={`${absoluteStepIndex}-${cmdIdx}`}
                      command={cmd}
                      animate={isCurrentStep}
                      delayMs={cmdIdx * 340}
                      seed={absoluteStepIndex * 101 + cmdIdx * 17 + 7}
                    />
                  ))}
                </g>
              );
            })}
          </g>

          {/* Persistent Manual Annotations Layer (Never reset by AI step animations) */}
          <g
            data-testid="whiteboard-annotations"
            data-stroke-count={totalAnnotations}
          >
            {annotations.map((stroke) => (
              <path
                key={stroke.id}
                d={pointsToSmoothSvgPath(stroke.points)}
                fill="none"
                stroke={stroke.color}
                strokeWidth={stroke.strokeWidth}
                strokeOpacity={stroke.opacity}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={
                  stroke.tool === 'highlighter'
                    ? { mixBlendMode: 'multiply' }
                    : undefined
                }
              />
            ))}
            {draftStroke && (
              <path
                d={pointsToSmoothSvgPath(draftStroke.points)}
                fill="none"
                stroke={draftStroke.color}
                strokeWidth={draftStroke.strokeWidth}
                strokeOpacity={draftStroke.opacity}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={
                  draftStroke.tool === 'highlighter'
                    ? { mixBlendMode: 'multiply' }
                    : undefined
                }
              />
            )}
          </g>
        </svg>

        {/* Floating Annotation Toolbar: docked neatly below SVG on narrow phones, floating over bottom margin on sm+ */}
        <div
          role="toolbar"
          aria-label="Whiteboard annotation tools"
          className="flex flex-wrap items-center justify-center gap-1.5 border-t border-[#ECE9E0] bg-[#FAF9F5]/95 px-2.5 py-2 sm:absolute sm:bottom-2.5 sm:left-1/2 sm:z-10 sm:-translate-x-1/2 sm:flex-nowrap sm:rounded-xl sm:border sm:border-[#DFDCD2] sm:bg-white/95 sm:px-2 sm:py-1 sm:shadow-md sm:backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => toggleTool('pen')}
            aria-label="Free-hand drawing tool"
            aria-pressed={activeTool === 'pen'}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
              activeTool === 'pen'
                ? 'bg-[#1D4ED8] text-white'
                : 'text-[#374151] hover:bg-[#F4F2EC] hover:text-[#1C1F26]'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Draw</span>
          </button>

          <button
            type="button"
            onClick={() => toggleTool('highlighter')}
            aria-label="Highlighter tool"
            aria-pressed={activeTool === 'highlighter'}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
              activeTool === 'highlighter'
                ? 'bg-[#FEF08A] text-[#713F12]'
                : 'text-[#374151] hover:bg-[#F4F2EC] hover:text-[#1C1F26]'
            }`}
          >
            <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Highlight</span>
          </button>

          {/* Ink / Highlighter Color Swatches when a tool is active */}
          {activeTool !== 'none' && (
            <div
              className="flex items-center gap-1 border-l border-[#E5E2D9] pl-2"
              role="group"
              aria-label="Stroke color"
            >
              {activeSwatches.map((swatch) => {
                const selected = currentSwatchColor === swatch.color;
                return (
                  <button
                    key={swatch.color}
                    type="button"
                    aria-label={swatch.label}
                    aria-pressed={selected}
                    onClick={() =>
                      activeTool === 'highlighter'
                        ? setHighlighterColor(swatch.color)
                        : setPenColor(swatch.color)
                    }
                    className={`flex h-6 w-6 items-center justify-center rounded-full border transition-transform ${
                      selected
                        ? 'scale-110 border-[#1C1F26] ring-2 ring-[#1D4ED8]/25'
                        : 'border-[#D1CEC4] hover:scale-105'
                    }`}
                  >
                    <span
                      className="h-4 w-4 rounded-full"
                      style={{ backgroundColor: swatch.color }}
                    />
                  </button>
                );
              })}
            </div>
          )}

          <div className="h-5 w-px bg-[#E5E2D9]" aria-hidden="true" />

          <button
            type="button"
            onClick={onClearAnnotations}
            disabled={totalAnnotations === 0}
            aria-label="Clear Annotations"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#525866] whitespace-nowrap shrink-0 transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#525866]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Annotations</span>
          </button>
        </div>
      </div>
    </div>
  );
};

