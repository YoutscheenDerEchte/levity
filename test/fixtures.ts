// Ereignisfolge aus dem Phase-0-Lauf gegen agy 1.5.27 (Pfade anonymisiert).
export const PROBE_UPDATES: any[] = [
  { sessionUpdate: "available_commands_update", availableCommands: [{ name: "goal", description: "Run until the specified goal is completely finished." }, { name: "compact", description: "Compact the conversation now." }, { name: "plan", description: "Plan carefully before executing a task." }] },
  { sessionUpdate: "usage_update", used: 0, size: 1000000 },
  { sessionUpdate: "session_info_update", title: "File Operations And Content Verification" },
  { sessionUpdate: "usage_update", used: 14518, size: 1000000 },
  { sessionUpdate: "tool_call", toolCallId: "t1", name: "run_command", args: { CommandLine: "Get-ChildItem | Select-Object Name" }, status: "in_progress", kind: "execute", title: "Get-ChildItem | Select-Object Name", rawInput: { CommandLine: "Get-ChildItem | Select-Object Name", WaitMsBeforeAsync: 3000, toolSummary: "List files" } },
  { sessionUpdate: "tool_call_update", toolCallId: "t1", name: "run_command", status: "pending", kind: "execute", title: "Get-ChildItem | Select-Object Name" },
  { sessionUpdate: "tool_call_update", toolCallId: "t1", name: "run_command", status: "in_progress", kind: "execute" },
  { sessionUpdate: "tool_call_update", toolCallId: "t1", name: "run_command", status: "completed", kind: "execute", rawOutput: { output: "Command exited with code 0.\n\nNo output from the command.", exit_code: 0 }, content: [{ type: "content", content: { type: "text", text: "Command exited with code 0.\n\nNo output from the command." } }] },
  { sessionUpdate: "tool_call", toolCallId: "t2", name: "write_file", status: "in_progress", kind: "edit", title: "File hello.txt", locations: [{ path: "C:\\ws\\hello.txt" }], rawInput: { Content: "hello from levity\n", Path: "C:\\ws\\hello.txt" } },
  { sessionUpdate: "tool_call_update", toolCallId: "t2", name: "write_file", status: "completed", kind: "edit", title: "File /C:/ws/hello.txt", locations: [{ path: "/C:/ws/hello.txt" }], rawOutput: {}, content: [{ type: "diff", path: "/C:/ws/hello.txt", newText: "hello from levity\n" }] },
  { sessionUpdate: "tool_call", toolCallId: "t3", name: "read_file", status: "in_progress", kind: "read", title: "File hello.txt", locations: [{ path: "C:\\ws\\hello.txt" }], rawInput: { Path: "C:\\ws\\hello.txt" } },
  { sessionUpdate: "tool_call_update", toolCallId: "t3", name: "read_file", status: "completed", kind: "read", rawOutput: "Showing lines 1-1 of 1\n1: hello from levity", content: [{ type: "content", content: { type: "text", text: "Showing lines 1-1 of 1\n1: hello from levity" } }] },
  { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "-" } },
  { sessionUpdate: "usage_update", used: 14844, size: 1000000 },
  { sessionUpdate: "agent_message_chunk", content: { type: "text", text: " The folder was empty when I listed it.\n- I created [hello.txt](file:///C:/ws/hello.txt)." } },
];

export const USAGE_JSON = JSON.stringify({
  conversation_id: "", status: "SUCCESS",
  command: {
    name: "usage",
    data: {
      groups: [
        { name: "Gemini Models", buckets: [
          { id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0, reset_time: "2026-12-13T19:52:03Z" },
          { id: "gemini-5h", name: "Five Hour Limit Remaining", window: "5h", disabled: true, remaining_fraction: 1 },
        ] },
        { name: "Claude and GPT models", buckets: [
          { id: "3p-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.989, reset_time: "2026-12-16T14:24:57Z" },
        ] },
      ],
    },
  },
});
