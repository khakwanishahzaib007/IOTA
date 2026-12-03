// =============================================================================
//  502 CARD GAME  -  Windows version
// =============================================================================
//  A two-player card game for the Windows console (Vs Player or Vs Computer).
//  Each round, players try to empty their hand. The loser of a round adds the
//  points of the cards left in their hand to their total. The first player to
//  reach 502 points loses the game; the other player is the winner and is saved
//  on the leaderboard (highscores.txt).
//
//  The code is split into four parts:
//    1. Common functions (given in the helper files, no marks)
//    2. Student 1: Deck and Rules       (never uses cin/cout)
//    3. Student 2: Screens, Input, Files (never decides a game rule)
//    4. Shared: playGame and main        (the only place both parts meet)
//
//  Cards are numbers 0-51: card = suit * 13 + value.
//  Suits:  0 = Spades, 1 = Hearts, 2 = Diamonds, 3 = Clubs
//  Values: 0 = Ace, 1 = Two ... 9 = Ten, 10 = Jack, 11 = Queen, 12 = King
// =============================================================================

#include <windows.h>    // Windows console colours (SetConsoleTextAttribute)
#include <iostream>     // cout, cin
#include <iomanip>      // setw, left (to line up the columns of a table)
#include <fstream>      // ifstream, ofstream (read and write highscores.txt)
#include <string>       // string, getline
#include <cstdlib>      // rand, srand, system, exit
#include <ctime>        // time (used once to seed srand)
using namespace std;

// =============================================================================
//  1. CONSTANTS (constants are allowed, global variables are not)
// =============================================================================
const int PLAYERS = 2;         // the game always has 2 players
const int DECK_SIZE = 52;      // cards in one deck
const int START_CARDS = 7;     // cards dealt to each player
const int MAX_HAND = 52;       // the most cards one hand can hold
const int LIMIT = 502;         // 502 or more loses the game
const int MAX_SCORES = 10;     // records kept in highscores.txt

const int SPADES = 0, HEARTS = 1, DIAMONDS = 2, CLUBS = 3;       // suits
const int ACE = 0, TWO = 1, SEVEN = 6, EIGHT = 7, JACK = 10;     // values
const int ACE_OF_SPADES = 0, SEVEN_OF_HEARTS = 19;               // special cards
const int NO_DEMAND = -1;      // no Jack demand is waiting
const int DRAW = 0;            // 0 = draw / accept a penalty or skip

// Console colours (same numbers as the Card Printing example)
const int BLACK = 0, WHITE = 7, GREY = 8, LIGHT_GREEN = 10, LIGHT_RED = 12;
const int BLUE = 9, CYAN = 11, MAGENTA = 13, YELLOW = 14, BRIGHT_WHITE = 15;

// Extra constants added by us
const int SUITS = 4;                              // number of suits in a deck
const int TEN = 9, QUEEN = 11, KING = 12;         // more card values
const int TWO_PENALTY = 2;                        // every 2 adds 2 cards to the penalty
const int ACE_PENALTY = 5;                        // the Ace of Spades penalty is 5
const int NO_CARD = -1;                           // drawCard returns this when no card is left
const int NO_WINNER = -1;                         // nobody has won the round yet
const int CARDS_PER_ROW = 10;                     // at most 10 cards in one printed row
const int LONGEST_NAME = 12;                      // longest player name we accept
const char SCORE_FILE[] = "highscores.txt";       // the leaderboard file

// =============================================================================
//  2. FUNCTION PROTOTYPES
// =============================================================================
// Common functions (given)
void setColor(int textColor, int bgColor);
void clearScreen();
int getSuit(int card);
int getValue(int card);
void printValue(int card);
void printSuit(int card);
void printPadding(int card);

// Student 1: Deck and Rules
void createDeck(int deck[], int &deckSize);
void shuffleDeck(int deck[], int deckSize);
int drawCard(int deck[], int &deckSize, int discardPile[], int &discardSize);
bool isLegalCard(int card, int topCard, int demandSuit, int pendingDraw, bool pendingSkip);
void applyCardEffect(int card, int chosenSuit, int &pendingDraw, bool &pendingSkip, int &demandSuit);
int getCardPoints(int card);
int chooseComputerCard(int hand[], int handSize, int topCard, int demandSuit, int pendingDraw, bool pendingSkip);
int chooseComputerSuit(int hand[], int handSize);
// Student 1 helpers
int removeCard(int hand[], int &handSize, int position);
int drawIntoHand(int hand[], int &handSize, int count, int deck[], int &deckSize, int discardPile[], int &discardSize);
bool hasValue(int hand[], int handSize, int value);
int getHandPoints(int hand[], int handSize);

// Student 2: Screens, Input and Files
int readChoice(int low, int high);
void showInstructions();
void setupPlayers(string names[], int colors[], bool isComputer[], bool vsComputer);
void showScoreboard(string names[], int colors[], int totals[], int handSize[], int roundNumber, int currentPlayer);
void showTopCard(int topCard, int deckSize, int pendingDraw, bool pendingSkip, int demandSuit);
void printHand(int hand[], int handSize, bool legal[]);
void showLeaderboard();
void saveWinner(string winnerName, int winnerScore);
// Student 2 helpers
string readLine();
void waitForEnter();
string readOneWord();
int readSuit();
void printMenuNumber(int number);
void printName(string name, int color);
void printCardName(int card, int textColor);
void printSuitName(int suit, int textColor);
void printPenaltyNotice(string name, int color, int pendingDraw, int topCard);
void showPassScreen(string name, int color);
int insertScore(string names[], int scores[], int &count, string name, int score);
void loadScores(string names[], int scores[], int &count);

// Shared
void playGame(bool vsComputer);
int main();

// =============================================================================
//  3. COMMON FUNCTIONS (copied from the helper files)
// =============================================================================

// Change the text and background colour of the console (colour numbers 0-15)
void setColor(int textColor, int bgColor) {
    HANDLE console = GetStdHandle(STD_OUTPUT_HANDLE);              // get the console
    SetConsoleTextAttribute(console, (bgColor << 4) | textColor); // apply the colours
}

// Clear the console screen
void clearScreen() {
    system("CLS");
}

// Return the suit: 0 = Spades, 1 = Hearts, 2 = Diamonds, 3 = Clubs
int getSuit(int card) {
    return card / 13;
}

// Return the value of a card: 0 = Ace, 1 = Two ... 12 = King
int getValue(int card) {
    return card % 13;
}

// Print the rank that people see (A, 2-10, J, Q, K) instead of the stored number
void printValue(int card) {
    int value = getValue(card);

    if (value == 0)
        cout << "A";                 // value 0 is an Ace
    else if (value == 10)
        cout << "J";                 // value 10 is a Jack
    else if (value == 11)
        cout << "Q";                 // value 11 is a Queen
    else if (value == 12)
        cout << "K";                 // value 12 is a King
    else
        cout << value + 1;           // number cards are stored one lower than their face
}

// Print the suit symbol using the Windows console characters 6, 3, 4 and 5
void printSuit(int card) {
    int suit = getSuit(card);

    if (suit == SPADES)
        cout << char(6);
    else if (suit == HEARTS)
        cout << char(3);
    else if (suit == DIAMONDS)
        cout << char(4);
    else
        cout << char(5);             // the remaining suit is Clubs
}

// Print spaces and the right border; a 10 already uses two characters
void printPadding(int card) {
    if (getValue(card) == 9)
        cout << " |";
    else
        cout << "  |";
}

// =============================================================================
//  4. STUDENT 1: DECK AND RULES
//     These functions never use cin or cout and never call Student 2 functions.
// =============================================================================

// Put the cards 0 to 51 into the deck
void createDeck(int deck[], int &deckSize) {
    for (int i = 0; i < DECK_SIZE; i++)
        deck[i] = i;                       // card number i: suit = i / 13, value = i % 13
    deckSize = DECK_SIZE;                  // the deck now holds 52 cards
}

// Mix the cards into a random order (Fisher-Yates shuffle, written by hand)
void shuffleDeck(int deck[], int deckSize) {
    for (int i = deckSize - 1; i > 0; i--) {
        int j = rand() % (i + 1);          // a random position from 0 to i
        int temp = deck[i];                // swap deck[i] and deck[j]
        deck[i] = deck[j];
        deck[j] = temp;
    }
}

// Take the top card; refill from the discard pile if empty.
// Returns NO_CARD (-1) when there is no card left anywhere.
int drawCard(int deck[], int &deckSize, int discardPile[], int &discardSize) {
    if (deckSize == 0) {
        // Only the top card is on the discard pile, so nothing can be reused
        if (discardSize <= 1)
            return NO_CARD;

        // Remember the top card of the discard pile; it stays on the table
        int topCard = discardPile[discardSize - 1];

        // Move every other discard card into the empty draw pile
        for (int i = 0; i < discardSize - 1; i++)
            deck[i] = discardPile[i];
        deckSize = discardSize - 1;

        // The discard pile now holds only the old top card
        discardPile[0] = topCard;
        discardSize = 1;

        shuffleDeck(deck, deckSize);       // mix the new draw pile
    }

    deckSize--;                            // the top card is the last filled position
    return deck[deckSize];
}

// Return true if the card can be played now
bool isLegalCard(int card, int topCard, int demandSuit, int pendingDraw, bool pendingSkip) {
    int suit = getSuit(card);
    int value = getValue(card);

    // 1. An 8 is waiting: only another 8 can be played
    if (pendingSkip)
        return value == EIGHT;

    // 2. A penalty is waiting: it can only be passed on with the same kind of card
    if (pendingDraw > 0) {
        if (getValue(topCard) == TWO)
            return value == TWO;           // a 2 penalty: only a 2
        return value == ACE;               // an Ace of Spades penalty: only an Ace
    }

    // 3. A Jack and the 7 of Hearts can be played on any card
    if (value == JACK || card == SEVEN_OF_HEARTS)
        return true;

    // 4. A Jack demand is waiting: the card must have the demanded suit
    if (demandSuit != NO_DEMAND)
        return suit == demandSuit;

    // 5. Normal turn: same suit or same value as the top card
    return suit == getSuit(topCard) || value == getValue(topCard);
}

// Update the waiting effects after a card is played
void applyCardEffect(int card, int chosenSuit, int &pendingDraw, bool &pendingSkip, int &demandSuit) {
    int value = getValue(card);

    demandSuit = NO_DEMAND;                          // playing any card ends an old demand

    if (value == TWO)
        pendingDraw = pendingDraw + TWO_PENALTY;     // 2, 4, 6 ... cards
    else if (card == ACE_OF_SPADES)
        pendingDraw = ACE_PENALTY;                   // 5 cards
    else if (value == ACE && pendingDraw > 0)
        pendingDraw = ACE_PENALTY;                   // another Ace passes the 5 on (stays 5)
    else if (value == EIGHT)
        pendingSkip = true;                          // the next player is skipped
    else if (value == JACK)
        demandSuit = chosenSuit;                     // the next player must follow this suit
}

// Return the penalty points of one card
int getCardPoints(int card) {
    int value = getValue(card);

    if (card == SEVEN_OF_HEARTS || card == ACE_OF_SPADES)
        return 100;
    if (value == TWO || value == EIGHT || value == JACK)
        return 30;
    if (value == ACE)
        return 20;                                   // the other three Aces
    if (value == TEN || value == QUEEN || value == KING)
        return 10;
    return 5;                                        // 3, 4, 5, 6, 9 and a 7 that is not a heart
}

// Pick a legal card (7 of Hearts first, then the most points).
// Return its position (1, 2, 3 ...), or 0 to draw.
int chooseComputerCard(int hand[], int handSize, int topCard, int demandSuit, int pendingDraw, bool pendingSkip) {
    int bestPosition = DRAW;              // 0 = no legal card found yet, so draw
    int bestPoints = -1;

    for (int i = 0; i < handSize; i++) {
        if (isLegalCard(hand[i], topCard, demandSuit, pendingDraw, pendingSkip)) {
            if (hand[i] == SEVEN_OF_HEARTS)
                return i + 1;             // wins the round at once, so play it first

            int points = getCardPoints(hand[i]);
            if (points > bestPoints) {    // get rid of the most expensive card
                bestPoints = points;
                bestPosition = i + 1;
            }
        }
    }
    return bestPosition;
}

// Return the suit the computer holds the most
int chooseComputerSuit(int hand[], int handSize) {
    int count[SUITS] = {0, 0, 0, 0};      // how many cards of each suit

    for (int i = 0; i < handSize; i++)
        count[getSuit(hand[i])]++;

    int bestSuit = SPADES;
    for (int suit = 1; suit < SUITS; suit++)
        if (count[suit] > count[bestSuit])
            bestSuit = suit;
    return bestSuit;
}

// ---------------------------- Student 1 helpers -----------------------------

// Remove the card at a position (1, 2, 3 ...) from a hand and return it
int removeCard(int hand[], int &handSize, int position) {
    int card = hand[position - 1];
    for (int i = position - 1; i < handSize - 1; i++)
        hand[i] = hand[i + 1];            // move every later card one place left
    handSize--;
    return card;
}

// Draw up to 'count' cards into a hand. Stops early if no card is left.
// Returns how many cards were really drawn.
int drawIntoHand(int hand[], int &handSize, int count, int deck[], int &deckSize, int discardPile[], int &discardSize) {
    int drawn = 0;
    while (drawn < count) {
        int card = drawCard(deck, deckSize, discardPile, discardSize);
        if (card == NO_CARD)
            break;                        // no cards anywhere: cancel the rest
        hand[handSize] = card;
        handSize++;
        drawn++;
    }
    return drawn;
}

// Return true if the hand holds at least one card of this value (for example an 8)
bool hasValue(int hand[], int handSize, int value) {
    for (int i = 0; i < handSize; i++)
        if (getValue(hand[i]) == value)
            return true;
    return false;
}

// Add up the penalty points of all the cards in a hand
int getHandPoints(int hand[], int handSize) {
    int total = 0;
    for (int i = 0; i < handSize; i++)
        total = total + getCardPoints(hand[i]);
    return total;
}

// =============================================================================
//  5. STUDENT 2: SCREENS, INPUT AND FILES
//     These functions never decide a game rule and never call Student 1 functions.
// =============================================================================

// Read a number between low and high (ask again if wrong)
int readChoice(int low, int high) {
    while (true) {
        string line = readLine();
        int length = line.length();

        // The answer must have 1 to 3 characters and every character must be a digit
        bool valid = (length >= 1 && length <= 3);
        int number = 0;
        for (int i = 0; i < length && valid; i++) {
            if (line[i] >= '0' && line[i] <= '9')
                number = number * 10 + (line[i] - '0');   // build the number digit by digit
            else
                valid = false;                            // a letter, space or symbol
        }

        if (valid && number >= low && number <= high)
            return number;

        setColor(LIGHT_RED, BLACK);
        cout << "Please enter a number from " << low << " to " << high << ": ";
        setColor(WHITE, BLACK);
    }
}

// Show the rules of the game
void showInstructions() {
    cout << "------------------------------------------------------------\n";
    cout << "                        INSTRUCTIONS\n";
    cout << "------------------------------------------------------------\n";
    printMenuNumber(1);
    cout << "Each player gets 7 cards. Empty your hand to win the round.\n";
    printMenuNumber(2);
    cout << "Match the top card by suit or value, or press 0 to draw.\n";
    printMenuNumber(3);
    cout << "J  : play on any card and choose the next suit.\n";
    printMenuNumber(4);
    cout << "2  : next player draws 2 (answer with a 2: 4, 6 ...).\n";
    printMenuNumber(5);
    printCardName(ACE_OF_SPADES, WHITE);
    cout << " : next player draws 5 (answer with any Ace).\n";
    printMenuNumber(6);
    cout << "8  : next player is skipped (answer with an 8).\n";
    printMenuNumber(7);
    printCardName(SEVEN_OF_HEARTS, WHITE);
    cout << " : play it and you win the round at once!\n";
    printMenuNumber(8);
    cout << "Cards left in the loser's hand are added to their total:\n";
    cout << "     ";
    printCardName(SEVEN_OF_HEARTS, WHITE);
    cout << " and ";
    printCardName(ACE_OF_SPADES, WHITE);
    cout << " = 100,  2 / 8 / J = 30,  other Aces = 20,\n";
    cout << "     10 / Q / K = 10,  every other card = 5.\n";
    printMenuNumber(9);
    cout << "Reach 502 points and you lose the game.\n";
    cout << "------------------------------------------------------------\n";
    cout << "(Press Enter to return to the Main Menu...)";
    waitForEnter();
}

// Read the names and colours of both players
void setupPlayers(string names[], int colors[], bool isComputer[], bool vsComputer) {
    const string COLOR_NAMES[4] = {"Blue", "Cyan", "Magenta", "Yellow"};
    const int COLOR_CODES[4] = {BLUE, CYAN, MAGENTA, YELLOW};

    // Start with empty players (BLACK means "no colour chosen yet")
    for (int p = 0; p < PLAYERS; p++) {
        names[p] = "";
        colors[p] = BLACK;
        isComputer[p] = false;
    }

    int humans = 2;
    if (vsComputer)
        humans = 1;

    for (int p = 0; p < humans; p++) {
        // ---- Name: one word, not too long, not already used ----
        if (vsComputer)
            cout << "\nEnter your name (one word): ";
        else
            cout << "\nEnter name for Player " << p + 1 << " (one word): ";

        string name = readOneWord();
        while (name == "" || (int)name.length() > LONGEST_NAME ||
               (p == 1 && name == names[0]) || (vsComputer && name == "Computer")) {
            setColor(LIGHT_RED, BLACK);
            if (name == "")
                cout << "A name must be exactly one word. Enter the name again: ";
            else if ((int)name.length() > LONGEST_NAME)
                cout << "A name can have at most " << LONGEST_NAME << " characters. Enter the name again: ";
            else
                cout << "That name is already taken. Enter a different name: ";
            setColor(WHITE, BLACK);
            name = readOneWord();
        }
        names[p] = name;

        // ---- Colour: Blue, Cyan, Magenta or Yellow, not already taken ----
        cout << "Choose a colour for " << names[p] << ":\n";
        for (int c = 0; c < 4; c++) {
            if (COLOR_CODES[c] == colors[0]) {           // Player 1 already has this colour
                setColor(GREY, BLACK);
                cout << c + 1 << ". " << COLOR_NAMES[c] << " (taken)   ";
            } else {
                setColor(COLOR_CODES[c], BLACK);
                cout << c + 1 << ". " << COLOR_NAMES[c] << "   ";
            }
        }
        setColor(WHITE, BLACK);
        cout << "\nEnter your choice (1-4): ";

        int choice = readChoice(1, 4);
        while (COLOR_CODES[choice - 1] == colors[0]) {
            setColor(LIGHT_RED, BLACK);
            cout << "That colour is already taken. Choose another (1-4): ";
            setColor(WHITE, BLACK);
            choice = readChoice(1, 4);
        }
        colors[p] = COLOR_CODES[choice - 1];
    }

    // Vs Computer: Player 2 is the computer and gets the first free colour
    if (vsComputer) {
        names[1] = "Computer";
        isComputer[1] = true;
        int c = 0;
        while (COLOR_CODES[c] == colors[0])
            c++;
        colors[1] = COLOR_CODES[c];
    }

    cout << "\nPlayers ready: ";
    printName(names[0], colors[0]);
    cout << " vs ";
    printName(names[1], colors[1]);
    cout << ". Press Enter to deal...";
    waitForEnter();
}

// Show the round number, totals and card counts
void showScoreboard(string names[], int colors[], int totals[], int handSize[], int roundNumber, int currentPlayer) {
    cout << "--------------------------------------------------\n";
    cout << "   502 CARD GAME                        ROUND " << roundNumber << "\n";
    cout << "==================================================\n";
    cout << "        Player          Total     Cards in hand\n";
    for (int p = 0; p < PLAYERS; p++) {
        if (p == currentPlayer)
            cout << "   >> ";                  // the arrow shows whose turn it is
        else
            cout << "      ";
        setColor(colors[p], BLACK);
        cout << left << setw(16) << names[p];
        setColor(WHITE, BLACK);
        cout << setw(10) << totals[p] << handSize[p] << "\n";
    }
    cout << "--------------------------------------------------\n";
}

// Show the draw pile count, top card and waiting effects
void showTopCard(int topCard, int deckSize, int pendingDraw, bool pendingSkip, int demandSuit) {
    cout << "Cards in draw pile: " << deckSize << "\n";

    // Draw the top card as a small box
    setColor(BRIGHT_WHITE, BLACK);
    cout << "Top card:  +-----+\n";
    cout << "           | ";
    printCardName(topCard, BRIGHT_WHITE);
    printPadding(topCard);
    cout << "\n           +-----+\n";

    // A message in yellow if something is waiting for this player
    setColor(YELLOW, BLACK);
    if (pendingSkip) {
        cout << "  SKIP: Play an 8 to pass the skip back, or press 0 to accept it.\n";
    } else if (pendingDraw > 0) {
        if (getValue(topCard) == TWO)
            cout << "  PENALTY: Play a 2 to pass it on, or press 0 to draw " << pendingDraw << " cards.\n";
        else
            cout << "  PENALTY: Play an Ace to pass it on, or press 0 to draw " << pendingDraw << " cards.\n";
    } else if (demandSuit != NO_DEMAND) {
        cout << "  JACK DEMAND: Play a card of ";
        printSuitName(demandSuit, YELLOW);
        cout << ", a Jack or ";
        printCardName(SEVEN_OF_HEARTS, YELLOW);
        cout << ", or press 0 to draw.\n";
    }
    setColor(WHITE, BLACK);
}

// Print the hand side by side (green = can play, grey = cannot)
void printHand(int hand[], int handSize, bool legal[]) {
    for (int start = 0; start < handSize; start = start + CARDS_PER_ROW) {
        int rowEnd = start + CARDS_PER_ROW;    // this row shows cards start .. rowEnd - 1
        if (rowEnd > handSize)
            rowEnd = handSize;

        // Line 1: top borders
        for (int i = start; i < rowEnd; i++) {
            int color = GREY;
            if (legal[i])
                color = LIGHT_GREEN;
            setColor(color, BLACK);
            cout << " +-----+";
        }
        cout << "\n";

        // Line 2: value and suit (the symbol is red for hearts and diamonds)
        for (int i = start; i < rowEnd; i++) {
            int color = GREY;
            if (legal[i])
                color = LIGHT_GREEN;
            setColor(color, BLACK);
            cout << " | ";
            printCardName(hand[i], color);
            printPadding(hand[i]);
        }
        cout << "\n";

        // Line 3: bottom borders
        for (int i = start; i < rowEnd; i++) {
            int color = GREY;
            if (legal[i])
                color = LIGHT_GREEN;
            setColor(color, BLACK);
            cout << " +-----+";
        }
        cout << "\n";

        // Line 4: the number the player types to choose each card
        setColor(WHITE, BLACK);
        for (int i = start; i < rowEnd; i++) {
            if (i + 1 < 10)
                cout << "   [" << i + 1 << "] ";
            else
                cout << "  [" << i + 1 << "] ";
        }
        cout << "\n";
    }
    setColor(WHITE, BLACK);
}

// Read highscores.txt and show the top 10
void showLeaderboard() {
    string names[MAX_SCORES];
    int scores[MAX_SCORES];
    int count = 0;
    loadScores(names, scores, count);

    cout << "==================================================\n";
    cout << "        LEADERBOARD  (lowest total is best)\n";
    cout << "==================================================\n";

    if (count == 0) {
        cout << "   No scores saved yet. Win a game to get on the board!\n";
    } else {
        cout << "    Rank   Name              Score\n";
        cout << "    ----   ----------------  -----\n";
        for (int i = 0; i < count; i++)
            cout << "    " << left << setw(7) << i + 1 << setw(18) << names[i] << scores[i] << "\n";
    }

    cout << "\nPress Enter to return to the main menu...";
    waitForEnter();
}

// Add a winner to highscores.txt (sorted, top 10 only)
void saveWinner(string winnerName, int winnerScore) {
    string names[MAX_SCORES];
    int scores[MAX_SCORES];
    int count = 0;
    loadScores(names, scores, count);     // the old records, already sorted

    int position = insertScore(names, scores, count, winnerName, winnerScore);
    if (position == -1) {
        cout << winnerName << "'s total of " << winnerScore << " is not in the top "
             << MAX_SCORES << ", so the leaderboard is not changed.\n";
        return;
    }

    ofstream file(SCORE_FILE);            // write the whole file again
    if (!file) {
        cout << "Sorry, " << SCORE_FILE << " could not be saved.\n";
        return;
    }

    for (int i = 0; i < count; i++)
        file << names[i] << " " << scores[i] << "\n";
    file.close();

    cout << winnerName << "'s total of " << winnerScore << " is saved at rank "
         << position + 1 << " on the leaderboard!\n";
}

// ---------------------------- Student 2 helpers -----------------------------

// Read one whole line typed by the user. If the input is closed
// (for example Ctrl+Z), end the program safely instead of looping forever.
string readLine() {
    string line;
    if (!getline(cin, line)) {
        cout << "\nInput closed. Goodbye!\n";
        exit(0);
    }
    return line;
}

// Wait until the user presses Enter
void waitForEnter() {
    readLine();
}

// Read a name. Returns "" if the line is empty or has more than one word.
string readOneWord() {
    string line = readLine();
    int length = line.length();
    string word = "";
    int words = 0;
    bool insideWord = false;

    for (int i = 0; i < length; i++) {
        if (line[i] == ' ' || line[i] == '\t') {
            insideWord = false;                 // a space ends a word
        } else {
            if (!insideWord) {                  // a new word starts here
                words++;
                insideWord = true;
            }
            word = word + line[i];
        }
    }

    if (words != 1)
        return "";
    return word;
}

// Ask a human player to choose a suit for a Jack. Returns 0-3 (SPADES ... CLUBS)
int readSuit() {
    cout << "Choose a suit:  ";
    for (int suit = 0; suit < SUITS; suit++) {
        printMenuNumber(suit + 1);
        printSuitName(suit, WHITE);
        cout << "   ";
    }
    cout << "\nEnter your choice (1-4): ";
    return readChoice(1, 4) - 1;            // menu 1-4 becomes suit 0-3
}

// Print a menu number in red, for example "1. "
void printMenuNumber(int number) {
    setColor(LIGHT_RED, BLACK);
    cout << number << ". ";
    setColor(WHITE, BLACK);
}

// Print a player's name in that player's colour
void printName(string name, int color) {
    setColor(color, BLACK);
    cout << name;
    setColor(WHITE, BLACK);
}

// Print a card inside a message, for example 10 of hearts as "10" + red heart.
// textColor is the colour to go back to afterwards.
void printCardName(int card, int textColor) {
    printValue(card);
    if (getSuit(card) == HEARTS || getSuit(card) == DIAMONDS)
        setColor(LIGHT_RED, BLACK);
    printSuit(card);
    setColor(textColor, BLACK);
}

// Print the name and symbol of a suit, for example "HEARTS" + red heart
void printSuitName(int suit, int textColor) {
    if (suit == SPADES)
        cout << "SPADES ";
    else if (suit == HEARTS)
        cout << "HEARTS ";
    else if (suit == DIAMONDS)
        cout << "DIAMONDS ";
    else
        cout << "CLUBS ";

    if (suit == HEARTS || suit == DIAMONDS)
        setColor(LIGHT_RED, BLACK);
    printSuit(suit * 13);                   // card number suit*13 is the Ace of that suit
    setColor(textColor, BLACK);
}

// Print who must answer a waiting penalty, for example "Sara must draw 4 cards or play a 2."
void printPenaltyNotice(string name, int color, int pendingDraw, int topCard) {
    printName(name, color);
    cout << " must draw " << pendingDraw << " cards or play ";
    if (getValue(topCard) == TWO)
        cout << "a 2.\n";
    else
        cout << "an Ace.\n";
}

// Vs Player: hide the screen until the next player is ready
void showPassScreen(string name, int color) {
    cout << "\n==================================================\n";
    cout << "          Pass the computer to ";
    printName(name, color);
    cout << ".\n          ";
    printName(name, color);
    cout << ", press Enter when you are ready...\n";
    cout << "==================================================\n";
    waitForEnter();
}

// Put one record into the sorted lists (lowest score first), keeping only the
// best MAX_SCORES. Returns the position (0 = first place), or -1 if it is not
// good enough. This is our own insertion, not a ready-made sort.
int insertScore(string names[], int scores[], int &count, string name, int score) {
    int position = 0;
    while (position < count && scores[position] <= score)
        position++;                         // skip every record that is better or equal

    if (position >= MAX_SCORES)
        return -1;                          // not in the top 10

    int last = count;                       // the first empty place
    if (last == MAX_SCORES)
        last = MAX_SCORES - 1;              // list is full: the worst record falls off

    for (int i = last; i > position; i--) {
        names[i] = names[i - 1];            // move records one place down
        scores[i] = scores[i - 1];
    }

    names[position] = name;
    scores[position] = score;
    if (count < MAX_SCORES)
        count++;
    return position;
}

// Read highscores.txt into the arrays, sorted from the lowest score.
// If the file does not exist yet, the list stays empty.
void loadScores(string names[], int scores[], int &count) {
    count = 0;

    ifstream file(SCORE_FILE);
    if (!file)
        return;                             // no file yet: empty leaderboard

    string name;
    int score;
    while (file >> name >> score)           // each line: name score
        insertScore(names, scores, count, name, score);
    file.close();
}

// =============================================================================
//  6. SHARED: playGame AND main
// =============================================================================

// Play one complete game (all rounds) in Vs Player or Vs Computer mode
void playGame(bool vsComputer) {
    // ---------------- Players ----------------
    string names[PLAYERS];
    int colors[PLAYERS];
    bool isComputer[PLAYERS];
    setupPlayers(names, colors, isComputer, vsComputer);

    // ---------------- Cards (2D array: one row for each player's hand) ----------------
    int hands[PLAYERS][MAX_HAND];
    int handSize[PLAYERS] = {0, 0};
    int deck[DECK_SIZE];
    int deckSize = 0;
    int discardPile[DECK_SIZE];
    int discardSize = 0;

    // ---------------- Scores and rounds ----------------
    int totals[PLAYERS] = {0, 0};
    int roundNumber = 0;
    int starter = 0;                          // Player 1 starts Round 1
    int roundWinner = NO_WINNER;
    bool gameOver = false;

    // ---------------- The three waiting effects ----------------
    int pendingDraw = 0;                      // cards the next player must draw (2, 4, 5 ...)
    bool pendingSkip = false;                 // true after an 8
    int demandSuit = NO_DEMAND;               // suit asked for by a Jack

    while (!gameOver) {
        // =========================== START A ROUND ===========================
        createDeck(deck, deckSize);
        shuffleDeck(deck, deckSize);
        discardSize = 0;
        handSize[0] = 0;
        handSize[1] = 0;

        // Deal 7 cards to each player, one card at a time (the starter gets the first card)
        for (int c = 0; c < START_CARDS; c++) {
            for (int k = 0; k < PLAYERS; k++) {
                int p = (starter + k) % PLAYERS;
                hands[p][handSize[p]] = drawCard(deck, deckSize, discardPile, discardSize);
                handSize[p]++;
            }
        }

        // Turn over the top card of the deck to start the discard pile (never put back)
        discardPile[0] = drawCard(deck, deckSize, discardPile, discardSize);
        discardSize = 1;
        int startCard = discardPile[0];

        roundNumber++;
        pendingDraw = 0;                      // clear the waiting effects
        pendingSkip = false;
        demandSuit = NO_DEMAND;
        roundWinner = NO_WINNER;

        int current = starter;                // whose turn it is
        int second = (starter + 1) % PLAYERS; // the other player
        bool chooseStartSuit = false;         // true when the starting card is a Jack

        clearScreen();
        cout << "==================================================\n";
        cout << "                     ROUND " << roundNumber << "\n";
        cout << "==================================================\n";
        printName(names[starter], colors[starter]);
        cout << " starts this round. The starting card is ";
        printCardName(startCard, WHITE);
        cout << ".\n";

        // ---------------- Effect of the starting card (Section 5.4) ----------------
        if (startCard == SEVEN_OF_HEARTS) {
            // The round ends at once: the lower total wins; equal totals: the starter wins
            roundWinner = starter;
            if (totals[second] < totals[starter])
                roundWinner = second;
            cout << "The round ends at once! ";
            if (totals[0] == totals[1])
                cout << "The totals are equal, so the starting player wins: ";
            else
                cout << "The player with the lower total wins: ";
            printName(names[roundWinner], colors[roundWinner]);
            cout << ".\n";
        } else if (getValue(startCard) == JACK) {
            chooseStartSuit = true;           // the starter chooses a suit instead of playing
            printName(names[starter], colors[starter]);
            cout << " chooses a suit, and ";
            printName(names[second], colors[second]);
            cout << " must follow it.\n";
        } else {
            // A 2, the Ace of Spades or an 8 starts a penalty or a skip (other cards do nothing)
            applyCardEffect(startCard, NO_DEMAND, pendingDraw, pendingSkip, demandSuit);
            if (pendingDraw > 0)
                printPenaltyNotice(names[starter], colors[starter], pendingDraw, startCard);
            if (pendingSkip) {
                if (hasValue(hands[starter], handSize[starter], EIGHT)) {
                    printName(names[starter], colors[starter]);
                    cout << " can play an 8 or accept the skip.\n";
                } else {
                    printName(names[starter], colors[starter]);
                    cout << " has no 8 and is skipped. ";
                    printName(names[second], colors[second]);
                    cout << " plays first.\n";
                    pendingSkip = false;
                    current = second;
                }
            }
        }

        if (roundWinner == NO_WINNER) {
            if (vsComputer) {
                cout << "\nPress Enter to start the round...";
                waitForEnter();
            } else {
                showPassScreen(names[current], colors[current]);
            }
        }

        // =============================== TURNS ===============================
        while (roundWinner == NO_WINNER) {
            int other = (current + 1) % PLAYERS;
            int next = other;                         // who plays after this turn
            int topCard = discardPile[discardSize - 1];

            // Which cards can be played now? (all grey when the player only chooses a suit)
            bool legal[MAX_HAND];
            for (int i = 0; i < handSize[current]; i++) {
                if (chooseStartSuit)
                    legal[i] = false;
                else
                    legal[i] = isLegalCard(hands[current][i], topCard, demandSuit, pendingDraw, pendingSkip);
            }

            // ---- Show the table: only a human sees it, and only their own hand ----
            if (!isComputer[current]) {
                clearScreen();
                showScoreboard(names, colors, totals, handSize, roundNumber, current);
                showTopCard(topCard, deckSize, pendingDraw, pendingSkip, demandSuit);
                cout << "\n";
                printName(names[current], colors[current]);
                cout << "'s hand  (";
                printName("green", LIGHT_GREEN);
                cout << " = can play, ";
                printName("grey", GREY);
                cout << " = cannot play)\n";
                printHand(hands[current], handSize[current], legal);
            }

            if (chooseStartSuit) {
                // ---- The starting card is a Jack: this player only chooses the suit ----
                int suit;
                if (isComputer[current]) {
                    suit = chooseComputerSuit(hands[current], handSize[current]);
                } else {
                    cout << "\nThe starting card is a Jack. ";
                    suit = readSuit();
                }
                applyCardEffect(startCard, suit, pendingDraw, pendingSkip, demandSuit);
                chooseStartSuit = false;

                if (!vsComputer)
                    clearScreen();                    // hide this hand before the next player comes
                printName(names[current], colors[current]);
                cout << " chose ";
                printSuitName(suit, WHITE);
                cout << ". ";
                printName(names[other], colors[other]);
                cout << " must follow it.\n";
            } else {
                // ---- Choose a card, or 0 to draw / accept ----
                int choice;
                if (isComputer[current]) {
                    choice = chooseComputerCard(hands[current], handSize[current], topCard,
                                                demandSuit, pendingDraw, pendingSkip);
                } else {
                    cout << "\n";
                    if (pendingSkip)
                        cout << "Choose an 8 (1-" << handSize[current] << ") or 0 to accept the skip: ";
                    else if (pendingDraw > 0)
                        cout << "Choose a card (1-" << handSize[current] << ") or 0 to draw "
                             << pendingDraw << " cards: ";
                    else
                        cout << "Choose a card (1-" << handSize[current] << ") or 0 to draw: ";

                    choice = readChoice(0, handSize[current]);
                    while (choice != DRAW && !legal[choice - 1]) {
                        setColor(LIGHT_RED, BLACK);
                        cout << "You cannot play ";
                        printCardName(hands[current][choice - 1], LIGHT_RED);
                        cout << " on ";
                        printCardName(topCard, LIGHT_RED);
                        cout << ". Choose again: ";
                        setColor(WHITE, BLACK);
                        choice = readChoice(0, handSize[current]);
                    }
                }

                if (choice == DRAW) {
                    if (!vsComputer)
                        clearScreen();                // hide this hand before the next player comes

                    if (pendingSkip) {
                        // Accept the skip: no card is drawn
                        pendingSkip = false;
                        printName(names[current], colors[current]);
                        cout << " accepts the skip.\n";
                    } else {
                        // Draw the waiting penalty, or 1 card in a normal turn
                        int wanted = 1;
                        if (pendingDraw > 0)
                            wanted = pendingDraw;
                        int pileBefore = deckSize;
                        int drawn = drawIntoHand(hands[current], handSize[current], wanted,
                                                 deck, deckSize, discardPile, discardSize);
                        pendingDraw = 0;              // the penalty has been paid

                        if (deckSize + drawn != pileBefore)   // the pile did not just shrink: it was refilled
                            cout << "(The draw pile was empty, so the discard pile was shuffled into a new draw pile.)\n";
                        printName(names[current], colors[current]);
                        cout << " drew " << drawn << " card";
                        if (drawn != 1)
                            cout << "s";
                        cout << ".\n";
                        if (drawn < wanted)
                            cout << "There are no more cards to draw, so the rest is cancelled.\n";
                    }
                } else {
                    // ---- Play the chosen card: move it from the hand to the discard pile ----
                    int card = removeCard(hands[current], handSize[current], choice);
                    discardPile[discardSize] = card;
                    discardSize++;

                    // A Jack asks for a suit (not needed if it was the last card)
                    int chosenSuit = NO_DEMAND;
                    if (getValue(card) == JACK && handSize[current] > 0) {
                        if (isComputer[current])
                            chosenSuit = chooseComputerSuit(hands[current], handSize[current]);
                        else
                            chosenSuit = readSuit();  // the hand is still on screen
                    }
                    applyCardEffect(card, chosenSuit, pendingDraw, pendingSkip, demandSuit);

                    if (!vsComputer)
                        clearScreen();                // hide this hand before the next player comes
                    printName(names[current], colors[current]);
                    cout << " played ";
                    printCardName(card, WHITE);

                    if (card == SEVEN_OF_HEARTS) {
                        cout << " and wins the round at once!\n";
                        roundWinner = current;
                    } else if (handSize[current] == 0) {
                        cout << ". That was the last card!\n";
                        roundWinner = current;
                        // A last 2 or Ace that leaves a penalty: the other player draws it now
                        if (pendingDraw > 0) {
                            int drawn = drawIntoHand(hands[other], handSize[other], pendingDraw,
                                                     deck, deckSize, discardPile, discardSize);
                            pendingDraw = 0;
                            printName(names[other], colors[other]);
                            cout << " cannot answer and draws " << drawn << " cards.\n";
                        }
                    } else if (chosenSuit != NO_DEMAND) {
                        cout << " and chose ";
                        printSuitName(chosenSuit, WHITE);
                        cout << ".\n";
                    } else {
                        cout << ".\n";
                    }
                }
            }

            // ---- Tell the next player what is waiting for them ----
            if (roundWinner == NO_WINNER) {
                if (pendingDraw > 0) {
                    printPenaltyNotice(names[other], colors[other], pendingDraw, discardPile[discardSize - 1]);
                } else if (pendingSkip) {
                    if (hasValue(hands[other], handSize[other], EIGHT)) {
                        printName(names[other], colors[other]);
                        cout << " can play an 8 or accept the skip.\n";
                    } else {
                        // No 8 to answer with: skipped automatically, the same player goes again
                        pendingSkip = false;
                        next = current;
                        printName(names[other], colors[other]);
                        cout << " has no 8 and is skipped. ";
                        printName(names[current], colors[current]);
                        cout << " plays again.\n";
                    }
                }
            }

            // ---- Pause, or pass the computer, before the next turn ----
            if (roundWinner == NO_WINNER) {
                if (!vsComputer) {
                    if (next == current) {
                        cout << "\nPress Enter to continue...";
                        waitForEnter();
                    } else {
                        showPassScreen(names[next], colors[next]);
                    }
                } else if (!isComputer[next]) {
                    // Vs Computer: pause so the human can read the moves before their turn
                    cout << "\nPress Enter to continue...";
                    waitForEnter();
                }
            }
            current = next;
        }

        // =========================== END OF THE ROUND ===========================
        int roundLoser = (roundWinner + 1) % PLAYERS;
        int roundPoints = getHandPoints(hands[roundLoser], handSize[roundLoser]);
        totals[roundLoser] = totals[roundLoser] + roundPoints;

        cout << "\n==================================================\n";
        cout << "                  ROUND " << roundNumber << " RESULT\n";
        cout << "==================================================\n";
        printName(names[roundWinner], colors[roundWinner]);
        cout << " wins round " << roundNumber << "!\n\n";

        cout << "Cards left in ";
        printName(names[roundLoser], colors[roundLoser]);
        cout << "'s hand:\n";
        bool noneLegal[MAX_HAND];
        for (int i = 0; i < handSize[roundLoser]; i++)
            noneLegal[i] = false;
        printHand(hands[roundLoser], handSize[roundLoser], noneLegal);

        // The points of each card, for example 100 + 30 + 5 = 135 points
        for (int i = 0; i < handSize[roundLoser]; i++) {
            if (i > 0)
                cout << " + ";
            cout << getCardPoints(hands[roundLoser][i]);
        }
        cout << " = " << roundPoints << " points\n\n";

        printName(names[roundLoser], colors[roundLoser]);
        cout << " adds " << roundPoints << " points and reaches " << totals[roundLoser] << " points.\n\n";
        cout << "      Player          This round   Total\n";
        for (int p = 0; p < PLAYERS; p++) {
            int thisRound = 0;
            if (p == roundLoser)
                thisRound = roundPoints;
            cout << "      ";
            setColor(colors[p], BLACK);
            cout << left << setw(16) << names[p];
            setColor(WHITE, BLACK);
            cout << setw(13) << thisRound << totals[p] << "\n";
        }

        if (totals[roundLoser] >= LIMIT) {
            gameOver = true;
        } else {
            starter = roundWinner;                   // the round winner starts the next round
            cout << "\nPress Enter to start Round " << roundNumber + 1 << "...";
            waitForEnter();
        }
    }

    // ============================== GAME OVER ==============================
    int winner = roundWinner;
    int gameLoser = (winner + 1) % PLAYERS;

    cout << "\n==================================================\n";
    cout << "                     GAME OVER\n";
    cout << "==================================================\n";
    cout << "   ";
    printName(names[gameLoser], colors[gameLoser]);
    cout << " reached " << LIMIT << " points and is eliminated.\n\n";
    cout << "   Final standings\n";
    cout << "   1st   ";
    setColor(colors[winner], BLACK);
    cout << left << setw(14) << names[winner];
    setColor(WHITE, BLACK);
    cout << "total  " << totals[winner] << "\n";
    cout << "   2nd   ";
    setColor(colors[gameLoser], BLACK);
    cout << left << setw(14) << names[gameLoser];
    setColor(WHITE, BLACK);
    cout << "total  " << totals[gameLoser] << "\n\n";

    if (isComputer[winner]) {
        cout << "   The Computer won, so the leaderboard is not changed.\n";
    } else {
        cout << "   ";
        saveWinner(names[winner], totals[winner]);
    }
    cout << "\nPress Enter to return to the main menu...";
    waitForEnter();
}

// Show the main menu again and again until the user chooses Exit
int main() {
    srand(time(0));                           // seed the random numbers only once

    int choice = 0;
    while (choice != 4) {
        clearScreen();
        cout << "==================================================\n";
        cout << "              WELCOME TO 502 CARD GAME\n";
        cout << "==================================================\n\n";
        cout << "                    MAIN MENU\n";
        cout << "--------------------------------------------------\n";
        printMenuNumber(1);
        cout << "Start New Game\n";
        printMenuNumber(2);
        cout << "Instructions\n";
        printMenuNumber(3);
        cout << "View Leaderboard\n";
        printMenuNumber(4);
        cout << "Exit\n";
        cout << "--------------------------------------------------\n\n";
        cout << "Enter your choice (1-4): ";
        choice = readChoice(1, 4);

        if (choice == 1) {
            // Choose the game mode
            clearScreen();
            cout << "==================================================\n";
            cout << "                    NEW GAME\n";
            cout << "==================================================\n";
            printMenuNumber(1);
            cout << "Vs Player   (two people on one computer)\n";
            printMenuNumber(2);
            cout << "Vs Computer\n";
            cout << "\nEnter your choice (1-2): ";
            int mode = readChoice(1, 2);
            clearScreen();
            playGame(mode == 2);
        } else if (choice == 2) {
            clearScreen();
            showInstructions();
        } else if (choice == 3) {
            clearScreen();
            showLeaderboard();
        }
    }

    clearScreen();
    cout << "Thanks for playing 502! Goodbye.\n";
    return 0;
}
