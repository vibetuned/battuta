/**
 * The browser's DOMParser, for tests that build a DocumentSession in node:
 * @xmldom/xmldom stands in for it (the core's own tests parse with it too).
 * The session asks the parsed document for a <parsererror>; xmldom throws
 * instead, so there is none to find.
 */
import { DOMParser as XmlDomParser } from "@xmldom/xmldom";

export function installDomParser(): void {
  (globalThis as unknown as { DOMParser: unknown }).DOMParser = class {
    parseFromString(xml: string, type: string): unknown {
      const doc = new XmlDomParser().parseFromString(xml, type) as unknown as Record<string, unknown>;
      doc["querySelector"] = () => null;
      return doc;
    }
  };
}
