import type { GraphNode } from "@glose/contracts";
import { Link } from "@tanstack/react-router";

export function FromLink({ node }: { readonly node: GraphNode }) {
  switch (node.kind) {
    case "source":
      return (
        <Link to="/sources/$sourceId" params={{ sourceId: node.id }} className="link-button">
          {node.title}
        </Link>
      );
    case "person":
      return (
        <Link
          to="/people/$personName"
          params={{ personName: node.id }}
          search={{}}
          className="link-button"
        >
          {node.title}
        </Link>
      );
    default:
      return (
        <Link to="/notes/$noteId" params={{ noteId: node.id }} className="link-button">
          {node.title}
        </Link>
      );
  }
}
