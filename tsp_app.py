import json
import math
import os
from functools import lru_cache
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


ROOT = Path(__file__).resolve().parent
MAX_EXACT_MATCHING_ODD_VERTICES = 20
MAX_POINTS = 16
MAX_REQUEST_BYTES = 16_384


def distance(a, b):
    return math.hypot(a["x"] - b["x"], a["y"] - b["y"])


def tour_distance(order):
    if len(order) < 2:
        return 0

    total = 0
    for index, point in enumerate(order):
        next_point = order[(index + 1) % len(order)]
        total += distance(point, next_point)
    return total


def path_distance(path, points, closed=False):
    if len(path) < 2:
        return 0

    total = 0
    for index in range(len(path) - 1):
        total += distance(points[path[index]], points[path[index + 1]])

    if closed and path[0] != path[-1]:
        total += distance(points[path[-1]], points[path[0]])

    return total


def build_distance_matrix(points):
    return [
        [distance(point, other_point) for other_point in points]
        for point in points
    ]


def minimum_spanning_tree(distance_matrix):
    point_count = len(distance_matrix)
    if point_count <= 1:
        return []

    selected = {0}
    edges = []

    while len(selected) < point_count:
        best_edge = None
        best_weight = math.inf

        for start in selected:
            for end in range(point_count):
                if end in selected:
                    continue

                weight = distance_matrix[start][end]
                if weight < best_weight:
                    best_edge = (start, end)
                    best_weight = weight

        edges.append(best_edge)
        selected.add(best_edge[1])

    return edges


def odd_degree_vertices(edges, point_count):
    degrees = [0] * point_count
    for start, end in edges:
        degrees[start] += 1
        degrees[end] += 1
    return [index for index, degree in enumerate(degrees) if degree % 2 == 1]


def minimum_weight_perfect_matching(odd_vertices, distance_matrix):
    odd_count = len(odd_vertices)
    if odd_count > MAX_EXACT_MATCHING_ODD_VERTICES:
        raise ValueError(
            "Christofides matching is limited to "
            f"{MAX_EXACT_MATCHING_ODD_VERTICES} odd-degree vertices in this readable demo."
        )

    @lru_cache(maxsize=None)
    def match(mask):
        if mask == 0:
            return 0, []

        first = (mask & -mask).bit_length() - 1
        remaining = mask & ~(1 << first)
        best_weight = math.inf
        best_pairs = []

        for second in range(first + 1, odd_count):
            if not remaining & (1 << second):
                continue

            next_mask = remaining & ~(1 << second)
            rest_weight, rest_pairs = match(next_mask)
            pair_weight = distance_matrix[odd_vertices[first]][odd_vertices[second]]
            total_weight = pair_weight + rest_weight

            if total_weight < best_weight:
                best_weight = total_weight
                best_pairs = [(odd_vertices[first], odd_vertices[second])] + rest_pairs

        return best_weight, best_pairs

    all_vertices_mask = (1 << odd_count) - 1
    return match(all_vertices_mask)[1]


def eulerian_tour(edges, start=0):
    graph = {}
    for edge_id, (a, b) in enumerate(edges):
        graph.setdefault(a, []).append((b, edge_id))
        graph.setdefault(b, []).append((a, edge_id))

    used_edges = set()
    stack = [start]
    path = []

    while stack:
        vertex = stack[-1]

        while graph.get(vertex) and graph[vertex][-1][1] in used_edges:
            graph[vertex].pop()

        if graph.get(vertex):
            next_vertex, edge_id = graph[vertex].pop()
            used_edges.add(edge_id)
            stack.append(next_vertex)
        else:
            path.append(stack.pop())

    return list(reversed(path))


def improve_with_two_opt(tour, points):
    best = list(tour)
    swaps = []
    if len(best) < 4:
        return best, swaps

    improved = True

    while improved:
        improved = False
        point_count = len(best)

        for i in range(point_count):
            for k in range(i + 2, point_count):
                if i == 0 and k == point_count - 1:
                    continue

                a = best[i]
                b = best[(i + 1) % point_count]
                c = best[k]
                d = best[(k + 1) % point_count]
                current = distance(points[a], points[b]) + distance(points[c], points[d])
                proposed = distance(points[a], points[c]) + distance(points[b], points[d])

                if proposed + 0.001 < current:
                    swaps.append({"order": list(best), "i": i, "k": k})
                    best[i + 1 : k + 1] = reversed(best[i + 1 : k + 1])
                    improved = True

    return best, swaps


def shortcut_indices(euler_path):
    seen = set()
    shortcut = []

    for vertex in euler_path:
        if vertex in seen:
            continue

        seen.add(vertex)
        shortcut.append(vertex)

    return shortcut


def christofides_details(points):
    if len(points) <= 2:
        basic_indices = list(range(len(points)))
        basic_distance = tour_distance(points)
        return {
            "mst_edges": [],
            "odd_vertices": [],
            "matching_edges": [],
            "multigraph_edges": [],
            "euler_path": basic_indices,
            "shortcut_path": basic_indices,
            "final_path": basic_indices,
            "two_opt_swaps": [],
            "tour": list(points),
            "step_distances": {
                "euler": basic_distance,
                "shortcut": basic_distance,
                "final": basic_distance,
            },
        }

    distance_matrix = build_distance_matrix(points)
    mst_edges = minimum_spanning_tree(distance_matrix)
    odd_vertices = odd_degree_vertices(mst_edges, len(points))
    matching_edges = minimum_weight_perfect_matching(odd_vertices, distance_matrix)
    multigraph_edges = mst_edges + matching_edges
    euler_path = eulerian_tour(multigraph_edges)
    shortcut_path = shortcut_indices(euler_path)
    final_path, two_opt_swaps = improve_with_two_opt(shortcut_path, points)
    final_tour = [points[index] for index in final_path]

    return {
        "mst_edges": mst_edges,
        "odd_vertices": odd_vertices,
        "matching_edges": matching_edges,
        "multigraph_edges": multigraph_edges,
        "euler_path": euler_path,
        "shortcut_path": shortcut_path,
        "final_path": final_path,
        "two_opt_swaps": two_opt_swaps,
        "tour": final_tour,
        "step_distances": {
            "euler": path_distance(euler_path, points),
            "shortcut": path_distance(shortcut_path, points, closed=True),
            "final": tour_distance(final_tour),
        },
    }


def validate_points(points):
    if len(points) > MAX_POINTS:
        raise ValueError(f"at most {MAX_POINTS} points are supported")
    for point in points:
        if not isinstance(point, dict):
            raise ValueError("each point must be an object")
        if "x" not in point or "y" not in point:
            raise ValueError("each point must include x and y")
        if any(
            isinstance(point[axis], bool)
            or not isinstance(point[axis], (int, float))
            or not -10_000 <= point[axis] <= 10_000
            or not math.isfinite(point[axis])
            for axis in ("x", "y")
        ):
            raise ValueError("point coordinates must be finite numbers between -10000 and 10000")


def solve_tsp(points):
    validate_points(points)
    details = christofides_details(points)
    return {
        "algorithm": "Christofides",
        "tour": details["tour"],
        "distance": tour_distance(details["tour"]),
        "steps": {
            "mstEdges": details["mst_edges"],
            "oddVertices": details["odd_vertices"],
            "matchingEdges": details["matching_edges"],
            "multigraphEdges": details["multigraph_edges"],
            "eulerPath": details["euler_path"],
            "shortcutPath": details["shortcut_path"],
            "finalPath": details["final_path"],
            "twoOptSwaps": details["two_opt_swaps"],
            "distances": details["step_distances"],
        },
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def serve_public_file(self):
        if self.path.split("?", 1)[0] not in ("/", "/index.html", "/styles.css", "/app.js"):
            self.send_error(404, "File not found")
            return
        if self.command == "HEAD":
            super().do_HEAD()
        else:
            super().do_GET()

    def do_GET(self):
        self.serve_public_file()

    def do_HEAD(self):
        self.serve_public_file()

    def do_POST(self):
        if self.path != "/tour":
            self.send_error(404, "Endpoint not found")
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
            if content_length < 1 or content_length > MAX_REQUEST_BYTES:
                raise ValueError("invalid request size")
            body = self.rfile.read(content_length)
            payload = json.loads(body)
            if not isinstance(payload, dict):
                raise ValueError("request body must be an object")
            points = payload.get("points", [])

            if not isinstance(points, list):
                raise ValueError("points must be a list")

            result = solve_tsp(points)
            self.send_json(result)
        except (json.JSONDecodeError, ValueError, KeyError, TypeError) as error:
            self.send_json({"error": str(error)}, status=400)

    def send_json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    host = "0.0.0.0" if os.environ.get("PORT") else "127.0.0.1"
    port = int(os.environ.get("PORT", "8765"))
    server = ThreadingHTTPServer((host, port), Handler)
    print(f"Traveling Salesman app running at http://{host}:{port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")


if __name__ == "__main__":
    main()
