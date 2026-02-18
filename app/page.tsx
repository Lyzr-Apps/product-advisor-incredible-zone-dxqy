'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { uploadAndTrainDocument, getDocuments, deleteDocuments, validateFile } from '@/lib/ragKnowledgeBase'
import type { RAGDocument } from '@/lib/ragKnowledgeBase'
import { useLyzrAgentEvents } from '@/lib/lyzrAgentEvents'
import { FiSend, FiPlus, FiSearch, FiX, FiChevronRight, FiChevronLeft, FiUpload, FiTrash2, FiMessageSquare, FiPackage, FiDollarSign, FiTag, FiLayers, FiFile, FiCheck, FiLoader, FiDatabase, FiInfo, FiChevronDown, FiChevronUp, FiCopy, FiGrid, FiStar } from 'react-icons/fi'

// ─── Constants ───────────────────────────────────────────────────────────────

const AGENT_ID = '699632d457d2aa7a58533d4c'
const RAG_ID = '699632c0e12ce168202c6239'

// ─── Types ───────────────────────────────────────────────────────────────────

interface Product {
  name: string
  description: string
  features: string[]
  price: string
  category: string
}

interface ParsedResponse {
  type: string
  message: string
  products: Product[]
  comparison_summary: string
}

interface ChatMessage {
  id: string
  role: 'user' | 'agent'
  content: string
  products: Product[]
  type: string
  comparison_summary: string
  timestamp: string
}

interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  createdAt: string
  sessionId: string
}

// ─── Sample Data ─────────────────────────────────────────────────────────────

const SAMPLE_CONVERSATIONS: Conversation[] = [
  {
    id: 'sample-1',
    title: 'Best laptops for design work',
    messages: [
      {
        id: 's1-m1',
        role: 'user',
        content: 'I need a laptop for graphic design work, budget around $1500',
        products: [],
        type: 'general',
        comparison_summary: '',
        timestamp: '2026-02-17T10:30:00Z',
      },
      {
        id: 's1-m2',
        role: 'agent',
        content: 'Based on your graphic design needs and $1500 budget, here are my top recommendations. Each of these laptops offers excellent color accuracy and processing power for creative work.',
        products: [
          {
            name: 'MacBook Air M3',
            description: 'Lightweight powerhouse with the M3 chip, featuring a stunning Liquid Retina display with P3 wide color gamut. Perfect for designers on the go.',
            features: ['M3 Chip', '16GB RAM', '512GB SSD', 'Liquid Retina Display', '18-hour Battery'],
            price: '$1,299',
            category: 'Laptops',
          },
          {
            name: 'Dell XPS 15',
            description: 'Premium Windows laptop with an OLED display delivering incredible contrast and color accuracy for professional design workflows.',
            features: ['Intel i7-13700H', '16GB RAM', '512GB SSD', 'OLED 3.5K Display', 'Thunderbolt 4'],
            price: '$1,449',
            category: 'Laptops',
          },
          {
            name: 'ASUS ProArt Studiobook',
            description: 'Purpose-built for creators with a color-calibrated display and NVIDIA RTX graphics for GPU-accelerated design tasks.',
            features: ['AMD Ryzen 9', '32GB RAM', '1TB SSD', 'NVIDIA RTX 4060', 'Pantone Validated'],
            price: '$1,599',
            category: 'Laptops',
          },
        ],
        type: 'recommendations',
        comparison_summary: '',
        timestamp: '2026-02-17T10:30:15Z',
      },
    ],
    createdAt: '2026-02-17T10:30:00Z',
    sessionId: 'sample-session-1',
  },
  {
    id: 'sample-2',
    title: 'Noise-cancelling headphones',
    messages: [
      {
        id: 's2-m1',
        role: 'user',
        content: 'Compare Sony WH-1000XM5 and Bose 700 headphones',
        products: [],
        type: 'general',
        comparison_summary: '',
        timestamp: '2026-02-16T14:00:00Z',
      },
      {
        id: 's2-m2',
        role: 'agent',
        content: 'Here is a detailed comparison of both premium noise-cancelling headphones:',
        products: [
          {
            name: 'Sony WH-1000XM5',
            description: 'Industry-leading noise cancellation with exceptional sound quality and 30-hour battery life.',
            features: ['30hr Battery', 'LDAC Codec', 'Multipoint', 'Speak-to-Chat', 'Auto NC Optimizer'],
            price: '$349',
            category: 'Headphones',
          },
          {
            name: 'Bose QuietComfort Ultra',
            description: 'Premium comfort with immersive spatial audio and world-class noise cancellation technology.',
            features: ['24hr Battery', 'Spatial Audio', 'CustomTune', 'Aware Mode', 'USB-C'],
            price: '$429',
            category: 'Headphones',
          },
        ],
        type: 'comparison',
        comparison_summary: 'The Sony WH-1000XM5 offers longer battery life (30 vs 24 hours) and slightly better noise cancellation at a lower price. The Bose QC Ultra provides superior spatial audio and arguably more comfortable fit for extended wear. Sony excels in value, while Bose leads in immersive audio experiences.',
        timestamp: '2026-02-16T14:00:20Z',
      },
    ],
    createdAt: '2026-02-16T14:00:00Z',
    sessionId: 'sample-session-2',
  },
]

const SUGGESTION_CHIPS = [
  { label: 'Electronics', icon: FiGrid },
  { label: 'Under $500', icon: FiDollarSign },
  { label: 'Compare products', icon: FiCopy },
  { label: 'Top rated items', icon: FiStar },
]

// ─── Helpers ─────────────────────────────────────────────────────────────────

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9)
}

function parseAgentResponse(result: any): ParsedResponse {
  const raw = result?.response?.result

  if (raw && typeof raw === 'object' && !Array.isArray(raw) && ('type' in raw || 'message' in raw || 'products' in raw)) {
    return {
      type: raw.type || 'general',
      message: raw.message || '',
      products: Array.isArray(raw.products) ? raw.products : [],
      comparison_summary: raw.comparison_summary || '',
    }
  }

  const textContent = raw?.text || raw?.message || raw?.response || raw?.content || raw?.answer
  if (typeof textContent === 'string') {
    try {
      const parsed = JSON.parse(textContent)
      if (parsed && typeof parsed === 'object') {
        return {
          type: parsed.type || 'general',
          message: parsed.message || textContent,
          products: Array.isArray(parsed.products) ? parsed.products : [],
          comparison_summary: parsed.comparison_summary || '',
        }
      }
    } catch {
      return { type: 'general', message: textContent, products: [], comparison_summary: '' }
    }
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return {
        type: parsed.type || 'general',
        message: parsed.message || raw,
        products: Array.isArray(parsed.products) ? parsed.products : [],
        comparison_summary: parsed.comparison_summary || '',
      }
    } catch {
      return { type: 'general', message: raw, products: [], comparison_summary: '' }
    }
  }

  const fallbackMsg = result?.response?.message || 'No response received.'
  return { type: 'general', message: fallbackMsg, products: [], comparison_summary: '' }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm leading-relaxed">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part
  )
}

function formatTimestamp(ts: string): string {
  try {
    const d = new Date(ts)
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function formatDate(ts: string): string {
  try {
    const d = new Date(ts)
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
  } catch {
    return ''
  }
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function TypingIndicator() {
  return (
    <div className="flex items-start gap-3 px-6">
      <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
        <FiPackage className="w-4 h-4 text-primary-foreground" />
      </div>
      <div className="bg-card border border-border/40 rounded-2xl rounded-tl-sm px-5 py-3 shadow-sm">
        <div className="flex gap-1.5 items-center">
          <div className="w-2 h-2 rounded-full bg-muted-foreground/50 animate-bounce" />
          <div className="w-2 h-2 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: '0.15s' }} />
          <div className="w-2 h-2 rounded-full bg-muted-foreground/50 animate-bounce" style={{ animationDelay: '0.3s' }} />
        </div>
      </div>
    </div>
  )
}

function ProductCard({ product, onViewDetails, onToggleCompare, isSelected }: {
  product: Product
  onViewDetails: () => void
  onToggleCompare: () => void
  isSelected: boolean
}) {
  const features = Array.isArray(product?.features) ? product.features : []
  return (
    <div className="bg-card border border-border/30 rounded-lg p-4 shadow-md hover:shadow-lg transition-all duration-200">
      <div className="flex items-start justify-between mb-2">
        <h4 className="font-semibold text-card-foreground text-sm tracking-wide">{product?.name ?? 'Unnamed Product'}</h4>
        {product?.price && (
          <span className="bg-accent text-accent-foreground text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ml-2">
            {product.price}
          </span>
        )}
      </div>
      {product?.category && (
        <div className="flex items-center gap-1 mb-2">
          <FiTag className="w-3 h-3 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">{product.category}</span>
        </div>
      )}
      <p className="text-xs text-muted-foreground leading-relaxed mb-3 line-clamp-3">{product?.description ?? ''}</p>
      {features.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {features.slice(0, 5).map((f, i) => (
            <span key={i} className="bg-secondary text-secondary-foreground text-xs px-2 py-0.5 rounded-md">{f}</span>
          ))}
          {features.length > 5 && (
            <span className="text-xs text-muted-foreground">+{features.length - 5} more</span>
          )}
        </div>
      )}
      <div className="flex items-center gap-2 pt-2 border-t border-border/20">
        <button onClick={onViewDetails} className="flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 transition-colors">
          View Details <FiChevronRight className="w-3 h-3" />
        </button>
        <button onClick={onToggleCompare} className={`ml-auto flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-md transition-all ${isSelected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'}`}>
          {isSelected ? <><FiCheck className="w-3 h-3" /> Selected</> : 'Compare'}
        </button>
      </div>
    </div>
  )
}

function AgentActivityPanel({ events, isConnected, isProcessing, lastThinkingMessage, activeAgentName }: {
  events: any[]
  isConnected: boolean
  isProcessing: boolean
  lastThinkingMessage: string | null
  activeAgentName: string | null
}) {
  const [expanded, setExpanded] = useState(false)
  const safeEvents = Array.isArray(events) ? events : []
  const recentEvents = safeEvents.slice(-8)

  if (!isProcessing && recentEvents.length === 0) return null

  return (
    <div className="mx-6 mb-3">
      <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors w-full">
        <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : isProcessing ? 'bg-amber-500 animate-pulse' : 'bg-muted-foreground/30'}`} />
        <span className="font-medium">Agent Activity</span>
        {activeAgentName && <span className="text-muted-foreground/70">- {activeAgentName}</span>}
        {isProcessing && lastThinkingMessage && (
          <span className="text-muted-foreground/60 truncate flex-1 text-left ml-1">{lastThinkingMessage.substring(0, 60)}...</span>
        )}
        <span className="ml-auto">{expanded ? <FiChevronUp className="w-3 h-3" /> : <FiChevronDown className="w-3 h-3" />}</span>
      </button>
      {expanded && recentEvents.length > 0 && (
        <div className="mt-2 bg-card/50 border border-border/20 rounded-lg p-3 max-h-40 overflow-y-auto">
          {recentEvents.map((ev, i) => (
            <div key={i} className="flex items-start gap-2 text-xs py-1 border-b border-border/10 last:border-0">
              <span className={`w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${ev?.status === 'completed' ? 'bg-green-500' : ev?.status === 'failed' ? 'bg-red-500' : 'bg-amber-500'}`} />
              <div className="min-w-0">
                <span className="text-muted-foreground/70">{ev?.event_type ?? 'event'}</span>
                {ev?.message && <p className="text-muted-foreground truncate">{ev.message.substring(0, 120)}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Main Page Component ─────────────────────────────────────────────────────

export default function Page() {
  // Session
  const [userId] = useState(() => 'user-' + Math.random().toString(36).substring(2, 10))

  // Conversations
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)

  // UI State
  const [inputValue, setInputValue] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [sampleDataOn, setSampleDataOn] = useState(false)

  // Product panel state
  const [detailProduct, setDetailProduct] = useState<Product | null>(null)
  const [selectedProducts, setSelectedProducts] = useState<Product[]>([])
  const [showComparison, setShowComparison] = useState(false)

  // Sidebar state
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [showKBManager, setShowKBManager] = useState(false)

  // KB state
  const [kbDocuments, setKbDocuments] = useState<RAGDocument[]>([])
  const [kbLoading, setKbLoading] = useState(false)
  const [kbError, setKbError] = useState<string | null>(null)
  const [kbUploadProgress, setKbUploadProgress] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Refs
  const chatEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Active conversation
  const activeConversation = useMemo(() => {
    const convos = sampleDataOn ? [...SAMPLE_CONVERSATIONS, ...conversations] : conversations
    return convos.find((c) => c.id === activeConversationId) ?? null
  }, [conversations, activeConversationId, sampleDataOn])

  const activeSessionId = activeConversation?.sessionId ?? null

  // Agent events
  const agentActivity = useLyzrAgentEvents(activeSessionId)

  // Filtered conversations for search
  const filteredConversations = useMemo(() => {
    const convos = sampleDataOn ? [...SAMPLE_CONVERSATIONS, ...conversations] : conversations
    if (!searchQuery.trim()) return convos
    const q = searchQuery.toLowerCase()
    return convos.filter((c) => c.title.toLowerCase().includes(q) || (c.messages.length > 0 && c.messages[0].content.toLowerCase().includes(q)))
  }, [conversations, searchQuery, sampleDataOn])

  // Auto-scroll to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeConversation?.messages?.length, loading])

  // Focus input on conversation change
  useEffect(() => {
    inputRef.current?.focus()
  }, [activeConversationId])

  // ─── KB functions ───

  const loadDocuments = useCallback(async () => {
    setKbLoading(true)
    setKbError(null)
    const result = await getDocuments(RAG_ID)
    if (result.success && Array.isArray(result.documents)) {
      setKbDocuments(result.documents)
    } else {
      setKbError(result.error || 'Failed to load documents')
    }
    setKbLoading(false)
  }, [])

  useEffect(() => {
    if (showKBManager) {
      loadDocuments()
    }
  }, [showKBManager, loadDocuments])

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const validation = validateFile(file)
    if (!validation.valid) {
      setKbError(validation.error || 'Invalid file type')
      return
    }

    setKbLoading(true)
    setKbError(null)
    setKbUploadProgress(`Uploading ${file.name}...`)

    const result = await uploadAndTrainDocument(RAG_ID, file)
    if (result.success) {
      setKbUploadProgress(`${file.name} uploaded and trained successfully.`)
      await loadDocuments()
    } else {
      setKbError(result.error || 'Upload failed')
      setKbUploadProgress(null)
    }
    setKbLoading(false)

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleDeleteDocument = async (docName: string) => {
    setKbLoading(true)
    setKbError(null)
    const result = await deleteDocuments(RAG_ID, [docName])
    if (result.success) {
      setKbDocuments((prev) => prev.filter((d) => d.fileName !== docName))
    } else {
      setKbError(result.error || 'Delete failed')
    }
    setKbLoading(false)
  }

  // ─── Chat functions ───

  const createNewConversation = useCallback(() => {
    const newConvo: Conversation = {
      id: generateId(),
      title: 'New Conversation',
      messages: [],
      createdAt: new Date().toISOString(),
      sessionId: 'session-' + generateId(),
    }
    setConversations((prev) => [newConvo, ...prev])
    setActiveConversationId(newConvo.id)
    setDetailProduct(null)
    setSelectedProducts([])
    setShowComparison(false)
    setError(null)
    agentActivity.reset()
  }, [agentActivity])

  const sendMessage = useCallback(async (messageText: string) => {
    const trimmed = messageText.trim()
    if (!trimmed || loading) return

    setError(null)
    let convoId = activeConversationId
    let sessionId = activeConversation?.sessionId

    // Create conversation if none active
    if (!convoId) {
      const newConvo: Conversation = {
        id: generateId(),
        title: trimmed.length > 40 ? trimmed.substring(0, 40) + '...' : trimmed,
        messages: [],
        createdAt: new Date().toISOString(),
        sessionId: 'session-' + generateId(),
      }
      setConversations((prev) => [newConvo, ...prev])
      setActiveConversationId(newConvo.id)
      convoId = newConvo.id
      sessionId = newConvo.sessionId
    }

    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: trimmed,
      products: [],
      type: 'general',
      comparison_summary: '',
      timestamp: new Date().toISOString(),
    }

    // Update title if first message
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id === convoId) {
          const isFirst = c.messages.length === 0
          return {
            ...c,
            title: isFirst ? (trimmed.length > 40 ? trimmed.substring(0, 40) + '...' : trimmed) : c.title,
            messages: [...c.messages, userMsg],
          }
        }
        return c
      })
    )

    setInputValue('')
    setLoading(true)
    agentActivity.setProcessing(true)

    try {
      const result = await callAIAgent(trimmed, AGENT_ID, {
        user_id: userId,
        session_id: sessionId,
      })

      if (result.success) {
        const parsed = parseAgentResponse(result)
        const agentMsg: ChatMessage = {
          id: generateId(),
          role: 'agent',
          content: parsed.message,
          products: parsed.products,
          type: parsed.type,
          comparison_summary: parsed.comparison_summary,
          timestamp: new Date().toISOString(),
        }

        setConversations((prev) =>
          prev.map((c) => {
            if (c.id === convoId) {
              return { ...c, messages: [...c.messages, agentMsg] }
            }
            return c
          })
        )
      } else {
        setError(result.error || 'Failed to get response from agent.')
      }
    } catch (err: any) {
      setError(err?.message || 'An unexpected error occurred.')
    } finally {
      setLoading(false)
      agentActivity.setProcessing(false)
    }
  }, [activeConversationId, activeConversation?.sessionId, loading, userId, agentActivity])

  const handleSend = () => {
    sendMessage(inputValue)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleSuggestionClick = (label: string) => {
    sendMessage(`Show me ${label.toLowerCase()} recommendations`)
  }

  const toggleCompareProduct = (product: Product) => {
    setSelectedProducts((prev) => {
      const exists = prev.some((p) => p.name === product.name)
      if (exists) return prev.filter((p) => p.name !== product.name)
      return [...prev, product]
    })
  }

  const isProductSelected = (product: Product) => {
    return selectedProducts.some((p) => p.name === product.name)
  }

  const messages = activeConversation?.messages ?? []

  // ─── Render ───

  return (
    <div className="h-screen flex bg-background text-foreground overflow-hidden">
      {/* ─── Left Sidebar ─── */}
      <div className={`${sidebarOpen ? 'w-64' : 'w-0'} flex-shrink-0 transition-all duration-300 overflow-hidden`}>
        <div className="w-64 h-full flex flex-col bg-card border-r border-border/30">
          {/* Logo / header */}
          <div className="p-4 border-b border-border/20">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
                <FiPackage className="w-4 h-4 text-primary-foreground" />
              </div>
              <div>
                <h1 className="font-serif text-sm font-semibold tracking-wide text-foreground">Product Advisor</h1>
                <p className="text-xs text-muted-foreground">AI Recommendations</p>
              </div>
            </div>
            <button onClick={createNewConversation} className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors">
              <FiPlus className="w-4 h-4" />
              New Chat
            </button>
          </div>

          {/* Search */}
          <div className="px-4 py-3">
            <div className="relative">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-background border border-border/30 rounded-lg text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary/50"
              />
            </div>
          </div>

          {/* Conversation List */}
          <div className="flex-1 overflow-y-auto px-2 pb-2">
            {filteredConversations.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-6">No conversations yet</p>
            )}
            {filteredConversations.map((convo) => (
              <button
                key={convo.id}
                onClick={() => {
                  setActiveConversationId(convo.id)
                  setDetailProduct(null)
                  setSelectedProducts([])
                  setShowComparison(false)
                  setError(null)
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg mb-1 transition-colors group ${activeConversationId === convo.id ? 'bg-primary/10 border border-primary/20' : 'hover:bg-muted/50'}`}
              >
                <div className="flex items-start gap-2">
                  <FiMessageSquare className="w-3.5 h-3.5 text-muted-foreground mt-0.5 flex-shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-foreground truncate">{convo.title}</p>
                    <p className="text-xs text-muted-foreground/60 mt-0.5">{formatDate(convo.createdAt)}</p>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Knowledge Base Section */}
          <div className="border-t border-border/20">
            <button onClick={() => setShowKBManager((p) => !p)} className="w-full flex items-center gap-2 px-4 py-3 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors">
              <FiDatabase className="w-3.5 h-3.5" />
              Knowledge Base
              <span className="ml-auto">{showKBManager ? <FiChevronUp className="w-3 h-3" /> : <FiChevronDown className="w-3 h-3" />}</span>
            </button>
            {showKBManager && (
              <div className="px-4 pb-4 space-y-3">
                {/* Upload */}
                <div>
                  <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt" onChange={handleFileUpload} className="hidden" id="kb-upload" />
                  <label htmlFor="kb-upload" className="flex items-center justify-center gap-2 w-full px-3 py-2 bg-secondary text-secondary-foreground text-xs font-medium rounded-lg cursor-pointer hover:bg-secondary/80 transition-colors">
                    <FiUpload className="w-3.5 h-3.5" />
                    Upload Catalog
                  </label>
                  <p className="text-xs text-muted-foreground/50 mt-1 text-center">PDF, DOCX, TXT</p>
                </div>

                {kbUploadProgress && (
                  <div className="flex items-center gap-2 text-xs text-green-700 bg-green-50 px-3 py-2 rounded-lg">
                    <FiCheck className="w-3 h-3 flex-shrink-0" />
                    <span className="truncate">{kbUploadProgress}</span>
                  </div>
                )}

                {kbError && (
                  <div className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">{kbError}</div>
                )}

                {/* Document List */}
                {kbLoading ? (
                  <div className="flex items-center justify-center py-3">
                    <FiLoader className="w-4 h-4 text-muted-foreground animate-spin" />
                  </div>
                ) : Array.isArray(kbDocuments) && kbDocuments.length > 0 ? (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {kbDocuments.map((doc, i) => (
                      <div key={doc?.id ?? i} className="flex items-center gap-2 text-xs bg-background px-2.5 py-2 rounded-lg group">
                        <FiFile className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                        <span className="truncate flex-1 text-foreground">{doc?.fileName ?? 'Unknown'}</span>
                        <button onClick={() => doc?.fileName && handleDeleteDocument(doc.fileName)} className="text-muted-foreground hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                          <FiTrash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground/50 text-center py-2">No documents uploaded</p>
                )}
              </div>
            )}
          </div>

          {/* Sample Data Toggle */}
          <div className="border-t border-border/20 px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground font-medium">Sample Data</span>
              <button
                onClick={() => {
                  setSampleDataOn((p) => !p)
                  if (!sampleDataOn && conversations.length === 0) {
                    setActiveConversationId('sample-1')
                  }
                }}
                className={`relative w-9 h-5 rounded-full transition-colors ${sampleDataOn ? 'bg-primary' : 'bg-muted'}`}
              >
                <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${sampleDataOn ? 'translate-x-4' : 'translate-x-0.5'}`} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Main Chat Area ─── */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Chat Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border/20 bg-card/50">
          <button onClick={() => setSidebarOpen((p) => !p)} className="p-1.5 rounded-lg hover:bg-muted/50 transition-colors text-muted-foreground">
            {sidebarOpen ? <FiChevronLeft className="w-4 h-4" /> : <FiChevronRight className="w-4 h-4" />}
          </button>
          <div className="flex-1 min-w-0">
            <h2 className="font-serif text-sm font-semibold tracking-wide text-foreground truncate">
              {activeConversation?.title ?? 'Product Recommendation Agent'}
            </h2>
            <p className="text-xs text-muted-foreground">Powered by AI -- ask about products, compare items, or get personalized suggestions</p>
          </div>
          {selectedProducts.length >= 2 && (
            <button onClick={() => setShowComparison(true)} className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground text-xs font-semibold rounded-lg hover:bg-accent/90 transition-colors shadow-sm">
              <FiLayers className="w-3.5 h-3.5" />
              Compare ({selectedProducts.length})
            </button>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          {messages.length === 0 && !loading ? (
            /* Welcome Screen */
            <div className="flex flex-col items-center justify-center h-full px-6 py-12">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-6">
                <FiPackage className="w-8 h-8 text-primary" />
              </div>
              <h2 className="font-serif text-2xl font-semibold text-foreground mb-2 tracking-wide">Welcome to Product Advisor</h2>
              <p className="text-sm text-muted-foreground text-center max-w-md mb-8 leading-relaxed">
                Describe what you are looking for, and I will find the best products for you. You can compare options, explore categories, or set a budget.
              </p>
              <div className="flex flex-wrap gap-3 justify-center max-w-lg">
                {SUGGESTION_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    onClick={() => handleSuggestionClick(chip.label)}
                    className="flex items-center gap-2 px-4 py-2.5 bg-card border border-border/30 rounded-xl text-sm text-foreground hover:bg-muted/50 hover:shadow-sm transition-all"
                  >
                    <chip.icon className="w-4 h-4 text-primary" />
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* Chat Messages */
            <div className="py-6 space-y-5">
              {messages.map((msg) => (
                <div key={msg.id}>
                  {msg.role === 'user' ? (
                    /* User Message */
                    <div className="flex justify-end px-6">
                      <div className="max-w-[75%]">
                        <div className="bg-primary text-primary-foreground rounded-2xl rounded-tr-sm px-5 py-3 shadow-sm">
                          <p className="text-sm leading-relaxed">{msg.content}</p>
                        </div>
                        <p className="text-xs text-muted-foreground/50 text-right mt-1 mr-1">{formatTimestamp(msg.timestamp)}</p>
                      </div>
                    </div>
                  ) : (
                    /* Agent Message */
                    <div className="px-6">
                      <div className="flex items-start gap-3 max-w-[85%]">
                        <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center flex-shrink-0 mt-1">
                          <FiPackage className="w-4 h-4 text-primary-foreground" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="bg-card border border-border/30 rounded-2xl rounded-tl-sm px-5 py-3 shadow-sm">
                            {msg.content && renderMarkdown(msg.content)}
                          </div>

                          {/* Comparison Summary */}
                          {msg.comparison_summary && (
                            <div className="mt-3 bg-accent/10 border border-accent/20 rounded-xl px-4 py-3">
                              <div className="flex items-center gap-2 mb-1.5">
                                <FiLayers className="w-3.5 h-3.5 text-accent" />
                                <span className="text-xs font-semibold text-accent">Comparison Summary</span>
                              </div>
                              <div className="text-xs text-foreground/80 leading-relaxed">{renderMarkdown(msg.comparison_summary)}</div>
                            </div>
                          )}

                          {/* Product Cards */}
                          {Array.isArray(msg.products) && msg.products.length > 0 && (
                            <div className={`mt-3 grid gap-3 ${msg.products.length === 1 ? 'grid-cols-1 max-w-sm' : 'grid-cols-1 md:grid-cols-2'}`}>
                              {msg.products.map((product, idx) => (
                                <ProductCard
                                  key={`${msg.id}-p-${idx}`}
                                  product={product}
                                  onViewDetails={() => setDetailProduct(product)}
                                  onToggleCompare={() => toggleCompareProduct(product)}
                                  isSelected={isProductSelected(product)}
                                />
                              ))}
                            </div>
                          )}

                          <p className="text-xs text-muted-foreground/50 mt-1.5 ml-1">{formatTimestamp(msg.timestamp)}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {/* Loading */}
              {loading && <TypingIndicator />}

              {/* Error */}
              {error && (
                <div className="px-6">
                  <div className="max-w-[85%] bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-start gap-2">
                    <FiInfo className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-sm font-medium text-red-700">Something went wrong</p>
                      <p className="text-xs text-red-600 mt-0.5">{error}</p>
                    </div>
                    <button onClick={() => setError(null)} className="ml-auto text-red-400 hover:text-red-600">
                      <FiX className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>
          )}
        </div>

        {/* Agent Activity */}
        <AgentActivityPanel
          events={agentActivity.events}
          isConnected={agentActivity.isConnected}
          isProcessing={agentActivity.isProcessing}
          lastThinkingMessage={agentActivity.lastThinkingMessage}
          activeAgentName={agentActivity.activeAgentName}
        />

        {/* Input Bar */}
        <div className="border-t border-border/20 bg-card/50 px-4 py-3">
          <div className="flex items-center gap-3 max-w-4xl mx-auto">
            <div className="flex-1 relative">
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Describe what you are looking for..."
                disabled={loading}
                className="w-full px-4 py-3 bg-background border border-border/30 rounded-xl text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/50 disabled:opacity-50 transition-all"
              />
            </div>
            <button
              onClick={handleSend}
              disabled={loading || !inputValue.trim()}
              className="w-11 h-11 rounded-xl bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
            >
              {loading ? <FiLoader className="w-4 h-4 animate-spin" /> : <FiSend className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* ─── Right Panel: Product Details ─── */}
      <div className={`${detailProduct ? 'w-80' : 'w-0'} flex-shrink-0 transition-all duration-300 overflow-hidden`}>
        {detailProduct && (
          <div className="w-80 h-full flex flex-col bg-card border-l border-border/30 overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-border/20">
              <h3 className="font-serif text-sm font-semibold tracking-wide text-foreground">Product Details</h3>
              <button onClick={() => setDetailProduct(null)} className="p-1 rounded-lg hover:bg-muted/50 transition-colors text-muted-foreground">
                <FiX className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Product name & price */}
              <div>
                <h4 className="font-serif text-lg font-semibold text-foreground tracking-wide">{detailProduct?.name ?? 'Unnamed'}</h4>
                {detailProduct?.price && (
                  <span className="inline-block mt-2 bg-accent text-accent-foreground text-sm font-semibold px-3 py-1 rounded-full">
                    {detailProduct.price}
                  </span>
                )}
              </div>

              {/* Category */}
              {detailProduct?.category && (
                <div className="flex items-center gap-2">
                  <FiTag className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">{detailProduct.category}</span>
                </div>
              )}

              {/* Description */}
              {detailProduct?.description && (
                <div>
                  <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Description</h5>
                  <p className="text-sm text-foreground/80 leading-relaxed">{detailProduct.description}</p>
                </div>
              )}

              {/* Features */}
              {Array.isArray(detailProduct?.features) && detailProduct.features.length > 0 && (
                <div>
                  <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Features</h5>
                  <div className="space-y-1.5">
                    {detailProduct.features.map((f, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <FiCheck className="w-3.5 h-3.5 text-accent flex-shrink-0" />
                        <span className="text-sm text-foreground/80">{f}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Compare toggle */}
              <div className="pt-3 border-t border-border/20">
                <button
                  onClick={() => toggleCompareProduct(detailProduct)}
                  className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${isProductSelected(detailProduct) ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'}`}
                >
                  {isProductSelected(detailProduct) ? (
                    <><FiCheck className="w-4 h-4" /> Added to Comparison</>
                  ) : (
                    <><FiLayers className="w-4 h-4" /> Add to Compare</>
                  )}
                </button>
                {selectedProducts.length >= 2 && (
                  <button onClick={() => setShowComparison(true)} className="w-full mt-2 flex items-center justify-center gap-2 px-4 py-2.5 bg-accent text-accent-foreground rounded-lg text-sm font-semibold hover:bg-accent/90 transition-colors">
                    Compare {selectedProducts.length} Products
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ─── Comparison Modal ─── */}
      {showComparison && selectedProducts.length >= 2 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-6">
          <div className="bg-card rounded-2xl shadow-2xl max-w-4xl w-full max-h-[85vh] flex flex-col border border-border/30">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border/20">
              <div className="flex items-center gap-2">
                <FiLayers className="w-5 h-5 text-primary" />
                <h3 className="font-serif text-lg font-semibold tracking-wide text-foreground">Product Comparison</h3>
              </div>
              <button onClick={() => setShowComparison(false)} className="p-1.5 rounded-lg hover:bg-muted/50 transition-colors text-muted-foreground">
                <FiX className="w-5 h-5" />
              </button>
            </div>

            {/* Comparison Table */}
            <div className="flex-1 overflow-auto p-6">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className="text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider py-3 px-4 border-b border-border/20 w-28">Attribute</th>
                      {selectedProducts.map((p, i) => (
                        <th key={i} className="text-left py-3 px-4 border-b border-border/20">
                          <span className="font-serif text-sm font-semibold text-foreground">{p?.name ?? 'Product'}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {/* Price */}
                    <tr className="border-b border-border/10">
                      <td className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase">Price</td>
                      {selectedProducts.map((p, i) => (
                        <td key={i} className="py-3 px-4">
                          <span className="bg-accent text-accent-foreground text-sm font-semibold px-2.5 py-1 rounded-full">{p?.price ?? 'N/A'}</span>
                        </td>
                      ))}
                    </tr>
                    {/* Category */}
                    <tr className="border-b border-border/10">
                      <td className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase">Category</td>
                      {selectedProducts.map((p, i) => (
                        <td key={i} className="py-3 px-4 text-sm text-foreground/80">{p?.category ?? 'N/A'}</td>
                      ))}
                    </tr>
                    {/* Description */}
                    <tr className="border-b border-border/10">
                      <td className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase align-top">Description</td>
                      {selectedProducts.map((p, i) => (
                        <td key={i} className="py-3 px-4 text-sm text-foreground/80 leading-relaxed">{p?.description ?? 'N/A'}</td>
                      ))}
                    </tr>
                    {/* Features */}
                    <tr>
                      <td className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase align-top">Features</td>
                      {selectedProducts.map((p, i) => {
                        const feats = Array.isArray(p?.features) ? p.features : []
                        return (
                          <td key={i} className="py-3 px-4">
                            <div className="flex flex-wrap gap-1.5">
                              {feats.map((f, fi) => (
                                <span key={fi} className="bg-secondary text-secondary-foreground text-xs px-2 py-0.5 rounded-md">{f}</span>
                              ))}
                              {feats.length === 0 && <span className="text-xs text-muted-foreground">N/A</span>}
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-border/20 flex items-center justify-between">
              <button onClick={() => { setSelectedProducts([]); setShowComparison(false) }} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
                Clear Selection
              </button>
              <button onClick={() => setShowComparison(false)} className="px-5 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors">
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Agent Status Badge (bottom-left) ─── */}
      <div className="fixed bottom-20 left-4 z-40">
        <div className="bg-card border border-border/30 rounded-lg px-3 py-2 shadow-sm max-w-xs">
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full flex-shrink-0 ${loading ? 'bg-amber-500 animate-pulse' : 'bg-green-500'}`} />
            <div className="min-w-0">
              <p className="text-xs font-medium text-foreground truncate">Product Recommendation Agent</p>
              <p className="text-xs text-muted-foreground/60">{loading ? 'Processing...' : 'Ready'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
