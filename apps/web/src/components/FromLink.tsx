import type { GraphNode } from "@glose/contracts";
import { Link } from "@tanstack/react-router";

export function FromLink({ node }: { readonly node: GraphNode }) {
  if (node.kind === "source") {
    return (
      <Link to="/sources/$sourceId" params={{ sourceId: node.id }} className="link-button">
        {node.title}
      </Link>
    );
  }
  if (node.kind === "person") {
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
  }
  return (
    <Link to="/notes/$noteId" params={{ noteId: node.id }} className="link-button">
      {node.title}
    </Link>
  );
}
