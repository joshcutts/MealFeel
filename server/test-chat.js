// Simple test script for the chat endpoint
// Run with: node test-chat.js

const API_BASE = 'http://localhost:5000/api';

async function testChatEndpoint() {
  const testQueries = [
    {
      name: "Meal Recall - Last Week",
      query: "What did I eat last week?",
      expectedIntent: "meal_recall"
    },
    {
      name: "Meal Recall - Specific Food",
      query: "When did I last have eggs?",
      expectedIntent: "meal_recall"
    },
    {
      name: "Symptom Analysis - Bloating",
      query: "What foods make me feel bloated?",
      expectedIntent: "symptom_analysis"
    },
    {
      name: "Symptom Analysis - Headaches",
      query: "Which ingredients might cause my headaches?",
      expectedIntent: "symptom_analysis"
    },
    {
      name: "General Question",
      query: "What are the health benefits of spinach?",
      expectedIntent: "general"
    }
  ];

  console.log('🚀 Testing Chat Endpoint\n');

  for (const test of testQueries) {
    console.log(`\n📝 Test: ${test.name}`);
    console.log(`Query: "${test.query}"`);
    
    try {
      const response = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: test.query,
          user_id: 204 // Test user
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      
      console.log(`✅ Intent: ${data.intent} (confidence: ${data.confidence})`);
      console.log(`📊 Meals found: ${data.meals_found}`);
      console.log(`🤖 Response: ${data.answer?.substring(0, 200)}...`);
      
      if (data.intent !== test.expectedIntent) {
        console.log(`⚠️  Expected intent: ${test.expectedIntent}, got: ${data.intent}`);
      }
      
    } catch (error) {
      console.error(`❌ Error: ${error.message}`);
    }
    
    console.log('-'.repeat(60));
  }
}

// Run the test
testChatEndpoint().catch(console.error); 