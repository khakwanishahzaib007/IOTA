// =============================================================================
//  502 CARD GAME  (Windows version)  -  STUDENT 2 PART ONLY
//  Programming Fundamentals project
//
//  Student 2: Screens, Input and Files
//    Graded: readChoice, showInstructions, setupPlayers, showScoreboard,
//            showTopCard, printHand, showLeaderboard, saveWinner
//    Helpers: readLine, waitForEnter, readOneWord, readSuit, printMenuNumber,
//             printName, printCardName, printSuitName, printPenaltyNotice,
//             showPassScreen, insertScore, loadScores
//
//  These functions read input, print screens and handle highscores.txt.
//  They never decide a game rule and never call Student 1 functions.
//  The main at the bottom is only a test menu so this part can be run and
//  checked on its own, before it is joined with Student 1 and playGame.
//
//  Every card is one number from 0 to 51: suit * 13 + value.
//  No global variables are used: only constants.
// =============================================================================

// 1. LIBRARIES
#include <windows.h>   // Windows console colours (SetConsoleTextAttribute)
#include <iostream>    // cout, cin
#include <iomanip>     // setw, left (to line up the columns of a table)
#include <fstream>     // ifstream, ofstream (read and write highscores.txt)
#include <string>      // string, getline
#include <cstdlib>     // rand, srand, system, exit
#include <ctime>       // time (used once to seed srand)
using namespace std;

// =============================================================================
//  CONSTANTS (constants are allowed, global variables are not)
// =============================================================================
const int PLAYERS = 2;        // the game always has 2 players
const int DECK_SIZE = 52;     // cards in one deck
const int START_CARDS = 7;    // cards dealt to each player
const int MAX_HAND = 52;      // the most cards one hand can hold
const int LIMIT = 502;        // 502 or more loses the game
const int MAX_SCORES = 10;    // records kept in highscores.txt

const int SPADES = 0, HEARTS = 1, DIAMONDS = 2, CLUBS = 3;      // suits
const int ACE = 0, TWO = 1, SEVEN = 6, EIGHT = 7, JACK = 10;    // values
const int ACE_OF_SPADES = 0, SEVEN_OF_HEARTS = 19;              // special cards
const int NO_DEMAND = -1;     // no Jack demand is waiting
const int DRAW = 0;           // 0 = draw / accept a penalty or skip

// Console colours (same numbers as the Card Printing example)
const int BLACK = 0, WHITE = 7, GREY = 8, LIGHT_GREEN = 10, LIGHT_RED = 12;
const int BLUE = 9, CYAN = 11, MAGENTA = 13, YELLOW = 14, BRIGHT_WHITE = 15;

// Extra constants added by us
const int SUITS = 4;                                // number of suits in a deck
const int TEN = 9, QUEEN = 11, KING = 12;           // more card values
const int TWO_PENALTY = 2;                          // every 2 adds 2 cards to the penalty
const int ACE_PENALTY = 5;                          // the Ace of Spades penalty is 5
const int NO_CARD = -1;                             // drawCard returns this when no card is left
const int NO_WINNER = -1;                           // nobody has won the round yet
const int CARDS_PER_ROW = 10;                       // at most 10 cards in one printed row
const int LONGEST_NAME = 12;                        // longest player name we accept
const char SCORE_FILE[] = "highscores.txt";         // the leaderboard file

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

// Test menu
int main();

// =============================================================================
//  3. COMMON FUNCTIONS (copied from the helper files)
// =============================================================================

// Change the text and background colour of the console (colour numbers 0-15)
void setColor(int textColor, int bgColor) {
    HANDLE console = GetStdHandle(STD_OUTPUT_HANDLE);              // get the console
    SetConsoleTextAttribute(console, (bgColor << 4) | textColor);  // apply the colours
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
        cout << "A";                // value 0 is an Ace
    else if (value == 10)
        cout << "J";                // value 10 is a Jack
    else if (value == 11)
        cout << "Q";                // value 11 is a Queen
    else if (value == 12)
        cout << "K";                // value 12 is a King
    else
        cout << value + 1;          // number cards are stored one lower than their face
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
        cout << char(5);            // the remaining suit is Clubs
}

// Print spaces and the right border; a 10 already uses two characters
void printPadding(int card) {
    if (getValue(card) == 9)
        cout << " |";
    else
        cout << "  |";
}

// =============================================================================
//  5. STUDENT 2: SCREENS, INPUT AND FILES
//     These functions never decide a game rule and never call Student 1.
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
    clearScreen();
    cout << "------------------------------------------------------------\n";
    cout << "                         INSTRUCTIONS\n";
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

    clearScreen();
    cout << "==================================================\n";
    if (vsComputer)
        cout << "                 NEW GAME: VS COMPUTER\n";
    else
        cout << "                 NEW GAME: VS PLAYER\n";
    cout << "==================================================\n";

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
            cout << "   >> ";                     // the arrow shows whose turn it is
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
        int rowEnd = start + CARDS_PER_ROW;   // this row shows cards start ... rowEnd - 1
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

    clearScreen();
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

// ---------------------------- Student 2 helpers ------------------------------

// Read one whole line typed by the user. If the input is closed
// (for example Ctrl+Z), end the program safely instead of looping forever.
string readLine() {
    string line;
    if (!getline(cin, line)) {
        cout << "\nInput closed. Goodbye!\n";
        exit(0);
    }
    // Remove a Windows carriage return left at the end of the line, if any
    if (line.length() > 0 && line[line.length() - 1] == '\r')
        line = line.substr(0, line.length() - 1);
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
            insideWord = false;               // a space ends a word
        } else {
            if (!insideWord) {                // a new word starts here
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

// Ask a human player to choose a suit for a Jack. Returns 0-3 (SPADES ... CLUBS).
int readSuit() {
    cout << "Choose a suit:  ";
    for (int suit = 0; suit < SUITS; suit++) {
        printMenuNumber(suit + 1);
        printSuitName(suit, WHITE);
        cout << "   ";
    }
    cout << "\nEnter your choice (1-4): ";
    return readChoice(1, 4) - 1;          // menu 1-4 becomes suit 0-3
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
    printSuit(suit * 13);                 // card number suit*13 is the Ace of that suit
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
        position++;                       // skip every record that is better or equal

    if (position >= MAX_SCORES)
        return -1;                        // not in the top 10

    int last = count;                     // the first empty place
    if (last == MAX_SCORES)
        last = MAX_SCORES - 1;            // list is full: the worst record falls off

    for (int i = last; i > position; i--) {
        names[i] = names[i - 1];          // move records one place down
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
        return;                           // no file yet: empty leaderboard

    string name;
    int score;
    while (file >> name >> score)         // each line: name score
        insertScore(names, scores, count, name, score);
    file.close();
}

// =============================================================================
//  6. TEST MENU (only for checking the Student 2 functions on their own)
// =============================================================================

// Show a menu that runs each Student 2 function with sample data
int main() {
    srand(time(0));                           // seed the random numbers only once
    setColor(WHITE, BLACK);

    // Sample data for the screens (in the full game playGame fills these)
    string names[PLAYERS] = {"Ali", "Sara"};
    int colors[PLAYERS] = {BLUE, YELLOW};
    bool isComputer[PLAYERS] = {false, false};
    int totals[PLAYERS] = {135, 60};
    int handSize[PLAYERS] = {12, 5};

    // A sample hand: A spades, 7 hearts, 9 clubs, 10 hearts, J diamonds, 2 clubs,
    // 8 spades, Q hearts, K diamonds, 4 clubs, 5 hearts, 3 spades
    int hand[MAX_HAND] = {0, 19, 47, 22, 36, 40, 7, 24, 38, 42, 17, 2};
    bool legal[MAX_HAND] = {false, true, true, false, true, false,
                            false, false, false, true, false, false};
    int topCard = CLUBS * 13 + 8;             // the 9 of clubs

    int choice = 0;
    while (choice != 9) {
        clearScreen();
        cout << "==================================================\n";
        cout << "          502 CARD GAME - STUDENT 2 TESTS\n";
        cout << "==================================================\n";
        printMenuNumber(1);
        cout << "readChoice        (type letters, 99, empty lines ...)\n";
        printMenuNumber(2);
        cout << "showInstructions\n";
        printMenuNumber(3);
        cout << "setupPlayers      (Vs Player and Vs Computer)\n";
        printMenuNumber(4);
        cout << "showScoreboard and showTopCard\n";
        printMenuNumber(5);
        cout << "printHand         (12 cards: two rows)\n";
        printMenuNumber(6);
        cout << "showLeaderboard\n";
        printMenuNumber(7);
        cout << "saveWinner        (type a name and a score)\n";
        printMenuNumber(8);
        cout << "readSuit, printPenaltyNotice and showPassScreen\n";
        printMenuNumber(9);
        cout << "Exit\n";
        cout << "--------------------------------------------------\n";
        cout << "Enter your choice (1-9): ";
        choice = readChoice(1, 9);

        if (choice == 1) {
            cout << "\nEnter a number from 0 to 10: ";
            int number = readChoice(0, 10);
            cout << "readChoice returned " << number << ".\n";
            cout << "\nPress Enter to continue...";
            waitForEnter();
        } else if (choice == 2) {
            showInstructions();
        } else if (choice == 3) {
            cout << "\n";
            printMenuNumber(1);
            cout << "Vs Player\n";
            printMenuNumber(2);
            cout << "Vs Computer\n";
            cout << "Enter your choice (1-2): ";
            bool vsComputer = (readChoice(1, 2) == 2);
            setupPlayers(names, colors, isComputer, vsComputer);
        } else if (choice == 4) {
            clearScreen();
            showScoreboard(names, colors, totals, handSize, 3, 0);
            cout << "\n--- no effect waiting ---\n";
            showTopCard(topCard, 23, 0, false, NO_DEMAND);
            cout << "\n--- a 2 penalty is waiting ---\n";
            showTopCard(CLUBS * 13 + TWO, 23, 4, false, NO_DEMAND);
            cout << "\n--- an Ace of Spades penalty is waiting ---\n";
            showTopCard(ACE_OF_SPADES, 23, 5, false, NO_DEMAND);
            cout << "\n--- a skip is waiting ---\n";
            showTopCard(SPADES * 13 + EIGHT, 23, 0, true, NO_DEMAND);
            cout << "\n--- a Jack demand is waiting ---\n";
            showTopCard(HEARTS * 13 + JACK, 23, 0, false, DIAMONDS);
            cout << "\nPress Enter to continue...";
            waitForEnter();
        } else if (choice == 5) {
            clearScreen();
            printName(names[0], colors[0]);
            cout << "'s hand  (";
            printName("green", LIGHT_GREEN);
            cout << " = can play, ";
            printName("grey", GREY);
            cout << " = cannot play)\n";
            printHand(hand, 12, legal);
            cout << "\nPress Enter to continue...";
            waitForEnter();
        } else if (choice == 6) {
            showLeaderboard();
        } else if (choice == 7) {
            cout << "\nWinner's name (one word): ";
            string name = readOneWord();
            while (name == "") {
                setColor(LIGHT_RED, BLACK);
                cout << "A name must be exactly one word. Enter the name again: ";
                setColor(WHITE, BLACK);
                name = readOneWord();
            }
            cout << "Winner's total (0-501): ";
            int score = readChoice(0, LIMIT - 1);
            saveWinner(name, score);
            cout << "\nPress Enter to continue...";
            waitForEnter();
        } else if (choice == 8) {
            cout << "\n";
            int suit = readSuit();
            cout << "You chose ";
            printSuitName(suit, WHITE);
            cout << " (suit number " << suit << ").\n";
            printPenaltyNotice(names[1], colors[1], 4, CLUBS * 13 + TWO);
            printPenaltyNotice(names[1], colors[1], 5, ACE_OF_SPADES);
            showPassScreen(names[1], colors[1]);
        }
    }

    clearScreen();
    cout << "Goodbye.\n";
    return 0;
}
