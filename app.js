const canvas = document.getElementById("canvas");
const context = canvas.getContext("2d");
const status = document.getElementById("status");
const pointCount = document.getElementById("pointCount");
const distance = document.getElementById("distance");
const stepButtons = [...document.querySelectorAll(".step-button")];
const toolButtons = {
  add: document.getElementById("addBtn"),
  delete: document.getElementById("deleteBtn"),
  move: document.getElementById("moveBtn"),
};
const colors = {
  blue: "#2563eb",
  purple: "#7c3aed",
  orange: "#f97316",
  green: "#16803c",
};

let points = [];
let result = null;
let step = -1;
let tool = "add";
let dragging = -1;
let requestVersion = 0;
let solveTimer;

function setTool(nextTool) {
  tool = nextTool;
  for (const [name, button] of Object.entries(toolButtons)) {
    button.classList.toggle("active", name === tool);
  }
  canvas.style.cursor = tool === "move" ? "grab" : "crosshair";
}

function setStep(nextStep) {
  step = nextStep;
  stepButtons.forEach((button, index) => {
    button.classList.toggle("active", index === step);
  });
  document.getElementById("prevStepBtn").disabled = !result || step <= 0;
  document.getElementById("nextStepBtn").disabled = !result || step >= 4;
  if (result) {
    const labels = ["Minimum spanning tree", "Odd vertices and matching", "Euler tour", "Shortcut tour", "Improved tour"];
    status.textContent = labels[step];
    const stepDistances = result.steps.distances;
    const value = step === 2 ? stepDistances.euler : step === 3 ? stepDistances.shortcut : step === 4 ? stepDistances.final : null;
    distance.textContent = value == null ? "-" : value.toFixed(1);
  }
  draw();
}

function resize() {
  const bounds = canvas.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(bounds.width * scale);
  canvas.height = Math.round(bounds.height * scale);
  context.setTransform(scale, 0, 0, scale, 0, 0);
  draw();
}

function drawPath(indices, color, closed = false, width = 2) {
  if (indices.length < 2) return;
  context.beginPath();
  context.moveTo(points[indices[0]].x, points[indices[0]].y);
  for (const index of indices.slice(1)) context.lineTo(points[index].x, points[index].y);
  if (closed) context.closePath();
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

function drawEdges(edges, color, width = 2) {
  for (const [start, end] of edges) drawPath([start, end], color, false, width);
}

function drawEulerPath(indices) {
  const traversals = new Map();
  for (let i = 0; i < indices.length - 1; i += 1) {
    const start = Math.min(indices[i], indices[i + 1]);
    const end = Math.max(indices[i], indices[i + 1]);
    const key = `${start}:${end}`;
    traversals.set(key, { start, end, count: (traversals.get(key)?.count || 0) + 1 });
  }

  context.strokeStyle = colors.purple;
  context.lineWidth = 2;
  for (const { start, end, count } of traversals.values()) {
    const a = points[start];
    const b = points[end];
    if (count === 1) {
      drawPath([start, end], colors.purple);
      continue;
    }

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) {
      context.beginPath();
      context.arc(a.x + 14, a.y, 14, 0, Math.PI * 2);
      context.stroke();
      continue;
    }

    const bulge = Math.min(40, Math.max(18, length * 0.22));
    const middleX = (a.x + b.x) / 2;
    const middleY = (a.y + b.y) / 2;
    for (const side of [-1, 1]) {
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.quadraticCurveTo(
        middleX + side * (-dy / length) * bulge,
        middleY + side * (dx / length) * bulge,
        b.x,
        b.y,
      );
      context.stroke();
    }
  }
}

function draw() {
  const { width, height } = canvas.getBoundingClientRect();
  context.clearRect(0, 0, width, height);
  if (result && step >= 0) {
    const details = result.steps;
    if (step <= 1) drawEdges(details.mstEdges, colors.blue);
    if (step === 1) drawEdges(details.matchingEdges, colors.orange, 3);
    if (step === 2) drawEulerPath(details.eulerPath);
    if (step === 3) drawPath(details.shortcutPath, colors.orange, true, 3);
    if (step === 4) {
      const remaining = new Set(points.map((_, index) => index));
      const order = result.tour.map(point => {
        const index = [...remaining].find(i => points[i].x === point.x && points[i].y === point.y);
        remaining.delete(index);
        return index;
      });
      drawPath(order, colors.green, true, 3);
    }
  }
  points.forEach((point, index) => {
    const odd = result && step === 1 && result.steps.oddVertices.includes(index);
    context.beginPath();
    context.arc(point.x, point.y, odd ? 8 : 7, 0, Math.PI * 2);
    context.fillStyle = odd ? colors.orange : colors.blue;
    context.fill();
    context.strokeStyle = "white";
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = "#202124";
    context.font = "12px system-ui, sans-serif";
    context.fillText(String(index + 1), point.x + 10, point.y - 8);
  });
}

function scheduleSolve() {
  clearTimeout(solveTimer);
  requestVersion += 1;
  result = null;
  step = -1;
  pointCount.textContent = String(points.length);
  distance.textContent = "-";
  stepButtons.forEach(button => {
    button.disabled = true;
    button.classList.remove("active");
  });
  document.getElementById("prevStepBtn").disabled = true;
  document.getElementById("nextStepBtn").disabled = true;
  if (!points.length) {
    status.textContent = "Add points, then choose a Christofides step.";
    draw();
    return;
  }
  status.textContent = "Calculating tour…";
  draw();
  const version = requestVersion;
  solveTimer = setTimeout(async () => {
    try {
      const response = await fetch("/tour", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ points }),
      });
      const data = await response.json();
      if (version !== requestVersion) return;
      if (!response.ok) throw new Error(data.error || "Could not calculate the tour");
      result = data;
      stepButtons.forEach(button => button.disabled = false);
      setStep(0);
    } catch (error) {
      if (version === requestVersion) status.textContent = error.message;
    }
  }, 120);
}

function canvasPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function nearestPoint(position) {
  let nearest = -1;
  let nearestDistance = 18;
  points.forEach((point, index) => {
    const candidate = Math.hypot(point.x - position.x, point.y - position.y);
    if (candidate < nearestDistance) {
      nearest = index;
      nearestDistance = candidate;
    }
  });
  return nearest;
}

canvas.addEventListener("pointerdown", event => {
  const position = canvasPosition(event);
  const nearest = nearestPoint(position);
  if (tool === "add") {
    if (points.length >= 16) {
      status.textContent = "This demo supports up to 16 points.";
      return;
    }
    points.push(position);
    scheduleSolve();
  } else if (tool === "delete" && nearest !== -1) {
    points.splice(nearest, 1);
    scheduleSolve();
  } else if (tool === "move" && nearest !== -1) {
    dragging = nearest;
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
  }
});

canvas.addEventListener("pointermove", event => {
  if (dragging === -1) return;
  points[dragging] = canvasPosition(event);
  draw();
});

function finishDrag() {
  if (dragging === -1) return;
  dragging = -1;
  canvas.style.cursor = "grab";
  scheduleSolve();
}
canvas.addEventListener("pointerup", finishDrag);
canvas.addEventListener("pointercancel", finishDrag);

for (const [name, button] of Object.entries(toolButtons)) {
  button.addEventListener("click", () => setTool(name));
}
document.getElementById("clearBtn").addEventListener("click", () => {
  points = [];
  scheduleSolve();
});
stepButtons.forEach((button, index) => button.addEventListener("click", () => setStep(index)));
document.getElementById("prevStepBtn").addEventListener("click", () => setStep(step - 1));
document.getElementById("nextStepBtn").addEventListener("click", () => setStep(step + 1));
window.addEventListener("resize", resize);
resize();
