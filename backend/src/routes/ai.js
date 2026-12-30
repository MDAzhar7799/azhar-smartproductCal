const express = require('express');
const { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } = require('@langchain/google-genai');
const { ChatPromptTemplate } = require('@langchain/core/prompts');
const { StringOutputParser } = require('@langchain/core/output_parsers');
const { Document } = require('@langchain/core/documents');
const auth = require('../middleware/auth');
const Product = require('../models/Product');
const Bill = require('../models/Bill');
const logger = require('../utils/logger');

const router = express.Router();

function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}

function keywordScore(query, text) {
  const tokens = query.toLowerCase().split(/\W+/).filter((t) => t.length > 1);
  if (!tokens.length) return 0;
  const hay = text.toLowerCase();
  return tokens.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0);
}

/**
 * Retrieve top-k relevant LangChain Documents using Gemini embeddings (with keyword fallback).
 */
async function retrieveRelevantDocs(docs, query, apiKey, topK = 8) {
  if (docs.length <= topK) return docs;

  try {
    const embeddings = new GoogleGenerativeAIEmbeddings({
      apiKey,
      model: 'text-embedding-004',
    });
    const [queryVec, docVecs] = await Promise.all([
      embeddings.embedQuery(query),
      embeddings.embedDocuments(docs.map((d) => d.pageContent)),
    ]);
    return docs
      .map((doc, idx) => ({ doc, score: cosineSimilarity(queryVec, docVecs[idx]) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((item) => item.doc);
  } catch (err) {
    logger.warn(`Embedding fallback to keyword RAG: ${err.message}`);
    return docs
      .map((doc) => ({ doc, score: keywordScore(query, doc.pageContent) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((item) => item.doc);
  }
}

function buildShopDocuments(shopkeeper, products, bills) {
  const docs = [];
  const totalRevenue = bills
    .filter((b) => b.paymentStatus === 'paid')
    .reduce((sum, b) => sum + (b.total || 0), 0);

  docs.push(
    new Document({
      pageContent: `Shop Summary: "${shopkeeper.shopName || 'SmartShop'}", Total Active Products: ${products.length}, Recent Bills: ${bills.length}, Paid Revenue (recent ${bills.length} bills): INR ${totalRevenue.toFixed(2)}.`,
      metadata: { type: 'summary', title: 'Shop Overview' },
    })
  );

  for (const p of products) {
    const stockText = p.stock === -1 ? 'Unlimited' : `${p.stock} ${p.unit || 'piece'}`;
    docs.push(
      new Document({
        pageContent: `Product: ${p.name} | Category: ${p.category || 'General'} | Price: INR ${p.price} per ${p.unit || 'piece'} | Stock: ${stockText} | AI Samples: ${p.sampleCount || 0}${p.aiTags?.length ? ` | Tags: ${p.aiTags.join(', ')}` : ''}`,
        metadata: { type: 'product', id: String(p._id), title: p.name },
      })
    );
  }

  for (const b of bills) {
    const itemsList = (b.items || []).map((i) => `${i.name} x${i.qty} (INR ${i.subtotal})`).join(', ');
    docs.push(
      new Document({
        pageContent: `Bill ${b.billCode || b.billNumber}: Total INR ${b.total} (GST INR ${b.gstAmount}), Status: ${b.paymentStatus}, Method: ${b.paymentMethod}, Date: ${new Date(b.createdAt).toISOString().slice(0, 10)}, Items: ${itemsList}`,
        metadata: { type: 'bill', id: String(b._id), title: b.billCode || `Bill #${b.billNumber}` },
      })
    );
  }

  return docs;
}

// POST /api/ai/chat — LangChain + Gemini RAG assistant
router.post('/chat', auth, async (req, res, next) => {
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) return res.status(400).json({ error: 'Message is required' });
    if (message.length > 1000) return res.status(400).json({ error: 'Message too long (max 1000 chars)' });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add it to environment variables to enable the AI Assistant.',
      });
    }

    const [products, bills] = await Promise.all([
      Product.find({ shopkeeper: req.shopkeeper._id, isActive: true }).limit(200).lean(),
      Bill.find({ shopkeeper: req.shopkeeper._id }).sort({ createdAt: -1 }).limit(50).lean(),
    ]);

    const allDocs = buildShopDocuments(req.shopkeeper, products, bills);
    const retrievedDocs = await retrieveRelevantDocs(allDocs, message, apiKey, 8);
    const context = retrievedDocs.map((d, i) => `[${i + 1}] ${d.pageContent}`).join('\n');

    const prompt = ChatPromptTemplate.fromMessages([
      [
        'system',
        'You are SmartShop AI Assistant for an auto parts & repair shop. Answer concisely and accurately using ONLY the retrieved shop inventory and billing context below. Format currency in INR (₹). If the answer is not in the context, say what data is missing.\n\nRetrieved Context:\n{context}',
      ],
      ['human', '{question}'],
    ]);

    const llm = new ChatGoogleGenerativeAI({
      apiKey,
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      temperature: 0.3,
      maxRetries: 1,
    });

    const chain = prompt.pipe(llm).pipe(new StringOutputParser());
    const reply = await chain.invoke({ context, question: message });

    res.json({
      reply,
      sources: retrievedDocs.map((d) => d.metadata),
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    });
  } catch (err) {
    logger.error(`AI chat error: ${err.message}`);
    next(err);
  }
});

module.exports = router;
