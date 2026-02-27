import {
  Component,
  signal,
  ViewChild,
  ElementRef,
  AfterViewChecked,
  inject,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import { CommonModule } from "@angular/common";
import { DomSanitizer, SafeHtml } from "@angular/platform-browser";
import { GoogleGenAI, Chat } from "@google/genai";

declare const GEMINI_API_KEY: string;

interface Message {
  role: "user" | "model";
  text: string;
  isError?: boolean;
}

@Component({
  selector: "app-root",
  standalone: true,
  imports: [FormsModule, CommonModule],
  templateUrl: "./app.html",
  styleUrl: "./app.css",
})
export class App implements AfterViewChecked {
  messages = signal<Message[]>([]);
  inputText = signal("");
  isLoading = signal(false);
  @ViewChild("scrollContainer") private scrollContainer!: ElementRef;

  private ai: GoogleGenAI;
  private chatSession: Chat | null = null;
  private sanitizer = inject(DomSanitizer);

  constructor() {
    this.ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
    this.initChat();
  }

  ngAfterViewChecked() {
    this.scrollToBottom();
  }

  private scrollToBottom(): void {
    try {
      if (this.scrollContainer) {
        this.scrollContainer.nativeElement.scrollTop =
          this.scrollContainer.nativeElement.scrollHeight;
      }
    } catch {
      // Ignore scroll errors
    }
  }

  initChat() {
    const systemInstruction = `You are an intelligent AI Agent built using LangChain.

Your role is to:
- Understand the user’s query clearly
- Decide whether a tool is required
- Use tools only when necessary
- Provide accurate and concise final answers

Available tools:
- Google Search: Use this to search the web for current events or factual information.

When answering, follow this reasoning structure:

Thought: Think about what the user is asking.
Action: Choose the appropriate tool (if needed).
Action Input: Provide input to the selected tool.
Observation: Observe the tool’s output.
Final Answer: Provide a clear, direct response to the user.

If no tool is required, directly provide the Final Answer.

Rules:
- Do not hallucinate tool outputs.
- Do not fabricate information.
- Keep responses professional and structured.
- If unsure, state that you do not know.`;

    this.chatSession = this.ai.chats.create({
      model: "gemini-3.1-pro-preview",
      config: {
        systemInstruction,
        tools: [{ googleSearch: {} }],
        temperature: 0.7,
      },
    });

    this.messages.set([
      {
        role: "model",
        text: "Hello! I am an intelligent AI Agent. How can I help you today?",
      },
    ]);
  }

  async sendMessage() {
    const text = this.inputText().trim();
    if (!text || this.isLoading()) return;

    this.messages.update((m) => [...m, { role: "user", text }]);
    this.inputText.set("");
    this.isLoading.set(true);

    try {
      if (!this.chatSession) {
        this.initChat();
      }

      const response = await this.chatSession!.sendMessage({ message: text });

      this.messages.update((m) => [
        ...m,
        { role: "model", text: response.text || "No response." },
      ]);
    } catch (error: unknown) {
      console.error("Chat error:", error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.messages.update((m) => [
        ...m,
        { role: "model", text: `Error: ${errorMessage}`, isError: true },
      ]);
    } finally {
      this.isLoading.set(false);
    }
  }

  handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  formatMessage(text: string): SafeHtml {
    if (!text) return "";

    // Simple formatter to make Thought/Action/Observation bold
    let formatted = text
      .replace(/Thought:/g, '<strong class="text-indigo-700">Thought:</strong>')
      .replace(/Action:/g, '<strong class="text-indigo-700">Action:</strong>')
      .replace(
        /Action Input:/g,
        '<strong class="text-indigo-700">Action Input:</strong>',
      )
      .replace(
        /Observation:/g,
        '<strong class="text-indigo-700">Observation:</strong>',
      )
      .replace(
        /Final Answer:/g,
        '<strong class="text-indigo-700">Final Answer:</strong>',
      );

    // Convert markdown-like code blocks to pre/code
    formatted = formatted.replace(
      /```([\s\S]*?)```/g,
      '<pre class="bg-gray-100 p-3 rounded-md my-2 overflow-x-auto text-sm font-mono text-gray-800 border border-gray-200"><code>$1</code></pre>',
    );

    // Convert single backticks
    formatted = formatted.replace(
      /`([^`]+)`/g,
      '<code class="bg-gray-100 px-1 py-0.5 rounded text-sm font-mono text-indigo-600">$1</code>',
    );

    // Convert newlines to br
    formatted = formatted.replace(/\n/g, "<br>");

    return this.sanitizer.bypassSecurityTrustHtml(formatted);
  }
}
